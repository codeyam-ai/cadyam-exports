// Walk the Charles by the Harvard houses, the second tile south of Harvard Square. Every building from the City of Cambridge's 3D model (its real
// shape, the assessor's wall type, storeys and year built), roofs and lawns from the city's 2025 aerial photo,
// streets, brick and concrete sidewalks and curbs from the city's ground plan. Brick, clapboard, stucco and
// stone walls with windows storey by storey, sun shadows, a sky.
// Walk at eye height or fly over it; a year hides what wasn't built yet.
//
// Data (ctx.table, literal names): buildings (id, year, floors, roof, ground,
// eave, top, cx, cz, v "x,y,z …" in 5 cm units, r/w roof and wall triangles as
// vertex indices, mat, name, kind), ground (a 2 m grid, rows north to south, h heights in m,
// water flags), photo (base64 JPEG chunks of the 700 m photo, in order), gclass (the ground plan as a PNG).
// Params: mode walk|fly, year, goto "x,z,yaw[,mode]" with a counter, keys (held
// keys from the page), stick "forward,turn" (the page's on-screen pad), sun.

var SIZE = 700, HALF = 350, EYE = 1.7;

vizkit.define({
  maxDpr: 1.25,
  params: {
    mode: { value: 'fly', options: ['fly', 'walk'], label: 'Fly over the city, or walk at eye height' },
    year: { value: 2026, min: 1000, max: 2026, label: 'Show only buildings built by this year (others stand as ghosts)' },
    goto: { value: '', label: 'Go to a place: "x,z,yaw,mode:<n>" in local metres (x east, z south of the centre)' },
    keys: { value: '', label: 'Keys the page holds down, e.g. "w,a": forward, left, back, right, turn left (q), turn right (e)' },
    stick: { value: '0,0', label: 'The page’s walking pad: "forward,turn", each −1..1' },
    sun: { value: 15, min: 7, max: 22, label: 'Hour of the day (a spring day): after about 20:00 windows and street lamps light up' },
    tint: { value: 0, min: 0, max: 1, label: 'Colour walls by the century they were built (0 off, 1 full)' },
    places: { value: '', label: 'Place names to label from above: "name|x|z|height;…"' },
    padLeft: { value: 0, label: 'CSS px on the left the page covers: the picture centres in the rest' },
    padRight: { value: 0, label: 'CSS px on the right the page covers' },
  },
  events: {
    ready: 'once the photo is in: {buildings, oldest: {year, id}, tallest}',
    pose: 'a few times a second: {x, z, yaw, mode, ground}',
    building: 'the building under the pointer’s click: {id, year, floors, top} or null',
    mode: 'the camera switched between walking and flying: {mode}',
    moved: 'the reader dragged the view',
  },

  init: function (ctx) {
    this.ctx = ctx; var gl = this.gl = ctx.gl;
    if (!gl) throw new Error('harvard-river needs WebGL2');
    this.read();
    this.programs();
    this.shadowSetup();
    this.cam = { x: -30, z: -120, yaw: 2.6, pitch: -0.05, mode: 'fly', fx: 0, fy: 20, fz: -40, dist: 470, fyaw: 0.4, fpitch: 0.5 };
    this.vel = [0, 0]; this.drag = null; this.held = {};
    this.input();
  },

  // ---- data ----------------------------------------------------------------------
  read: function () {
    var ctx = this.ctx, gl = this.gl, self = this;
    var B = ctx.table('dataset:buildings').columns, G = ctx.table('dataset:ground').columns;
    this.photo = this.texture(ctx.table('dataset:photo').columns, function (img) { self.photoReady = true; self.roofLook(img); });
    this.outer = this.texture(ctx.table('dataset:outer').columns, function () {});
    this.gcTex = this.dataTex(ctx.table('dataset:gclass').columns);
    this.photoReady = false;
    this.readMeshes(B, G);
    this.readTrees(ctx.table('dataset:trees').columns);
    this.readProps(ctx.table('dataset:props').columns, ctx.table('dataset:bridges').columns);
    this.materials(ctx.table('dataset:tex').columns);
    this.groundAO(); this.roofLook(null);
    this.readLife(ctx.table('dataset:bikes').columns, ctx.table('dataset:terrace').columns, { v: [], k: [] });
  },
  // ---- street life: parked bikes, café terraces, people walking and cycling ----
  readLife: function (BK, TR, PA) {
    var gl = this.gl, self = this;
    // a tiny mesh kit: pos, normal, colour + part id (0 shirt, 1-2 legs, 3-4 arms, 5 skin, 6 hair, 10 bike frame, 11 black, 12 saddle, 13 metal, 20 as given, 21 parasol cloth)
    var Mesh = function () { this.p = []; this.n = []; this.c = []; };
    Mesh.prototype.tri = function (a, b, c, part, rgb) {
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1, me = this;
      [a, b, c].forEach(function (q) { me.p.push(q[0], q[1], q[2]); me.n.push(nx / l, ny / l, nz / l); me.c.push(rgb ? rgb[0] : 0, rgb ? rgb[1] : 0, rgb ? rgb[2] : 0, part); });
    };
    // an oriented box from a to b (its long axis), w wide and t thick
    Mesh.prototype.seg = function (a, b, w, t, part, rgb, up) {
      var d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]) || 1; d = [d[0] / L, d[1] / L, d[2] / L];
      up = up || (Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
      var s = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], sl = Math.hypot(s[0], s[1], s[2]) || 1; s = [s[0] / sl, s[1] / sl, s[2] / sl];
      var u = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]];
      var P = function (o, i, j) { return [o[0] + s[0] * i * w / 2 + u[0] * j * t / 2, o[1] + s[1] * i * w / 2 + u[1] * j * t / 2, o[2] + s[2] * i * w / 2 + u[2] * j * t / 2]; };
      var me = this, q = function (A, B, C, D) { me.tri(A, B, C, part, rgb); me.tri(A, C, D, part, rgb); };
      var a00 = P(a, -1, -1), a10 = P(a, 1, -1), a11 = P(a, 1, 1), a01 = P(a, -1, 1), b00 = P(b, -1, -1), b10 = P(b, 1, -1), b11 = P(b, 1, 1), b01 = P(b, -1, 1);
      q(a00, a10, b10, b00); q(a10, a11, b11, b10); q(a11, a01, b01, b11); q(a01, a00, b00, b01); q(a00, a01, a11, a10); q(b00, b10, b11, b01);
    };
    Mesh.prototype.ring = function (cx, cy, r, w, t, part, rgb, N) { N = N || 16; for (var i = 0; i < N; i++) { var a0 = i / N * 6.2832, a1 = (i + 1) / N * 6.2832; this.seg([cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, 0], [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, 0], w, t, part, rgb, [0, 0, 1]); } };
    var bikeInto = function (m) {
      var K = [0.03, 0.03, 0.03], M = [0.55, 0.56, 0.58];
      [-0.53, 0.53].forEach(function (x) { m.ring(x, 0.34, 0.33, 0.045, 0.04, 11, K); m.seg([x, 0.34, -0.04], [x, 0.34, 0.04], 0.05, 0.05, 13, M); for (var k = 0; k < 4; k++) { var a = k / 4 * 3.1416; m.seg([x - Math.cos(a) * 0.3, 0.34 - Math.sin(a) * 0.3, 0], [x + Math.cos(a) * 0.3, 0.34 + Math.sin(a) * 0.3, 0], 0.006, 0.006, 13, M); } });
      var BB = [-0.05, 0.3, 0], ST = [-0.2, 0.82, 0], HT = [0.38, 0.86, 0], FH = [0.53, 0.34, 0], RH = [-0.53, 0.34, 0];
      m.seg(RH, BB, 0.03, 0.03, 10); m.seg(BB, ST, 0.035, 0.035, 10); m.seg(RH, ST, 0.025, 0.025, 10); m.seg(BB, [0.36, 0.72, 0], 0.04, 0.04, 10); m.seg([-0.2, 0.8, 0], [0.38, 0.84, 0], 0.035, 0.035, 10);
      m.seg(HT, FH, 0.03, 0.03, 10); m.seg([0.33, 0.98, 0], HT, 0.03, 0.03, 13, M); m.seg([0.27, 1.0, -0.28], [0.27, 1.0, 0.28], 0.025, 0.025, 11, K);
      m.seg([-0.31, 0.92, 0], [-0.08, 0.92, 0], 0.13, 0.05, 12, [0.05, 0.04, 0.04]); m.seg([-0.2, 0.82, 0], [-0.2, 0.9, 0], 0.025, 0.025, 13, M);
      m.seg([-0.58, 0.72, -0.13], [-0.2, 0.72, -0.13], 0.015, 0.015, 11, K); m.seg([-0.58, 0.72, 0.13], [-0.2, 0.72, 0.13], 0.015, 0.015, 11, K); m.seg([-0.58, 0.73, 0], [-0.2, 0.73, 0], 0.26, 0.01, 11, K);
      m.seg([-0.75, 0.7, 0], [-0.5, 0.74, 0], 0.11, 0.02, 10); m.seg([0.45, 0.68, 0], [0.75, 0.6, 0], 0.11, 0.02, 10);
      m.seg([-0.05, 0.3, -0.1], [-0.05, 0.3, 0.1], 0.03, 0.03, 13, M);
    };
    var bikeFar = function (m) {
      var K = [0.03, 0.03, 0.03];
      [-0.53, 0.53].forEach(function (x) { m.ring(x, 0.34, 0.33, 0.06, 0.05, 11, K, 7); });
      var BB = [-0.05, 0.3, 0], ST = [-0.2, 0.82, 0], HT = [0.38, 0.86, 0], FH = [0.53, 0.34, 0], RH = [-0.53, 0.34, 0];
      m.seg(RH, BB, 0.04, 0.04, 10); m.seg(BB, ST, 0.045, 0.045, 10); m.seg(BB, [0.36, 0.72, 0], 0.05, 0.05, 10); m.seg(HT, FH, 0.04, 0.04, 10); m.seg([0.27, 1.0, -0.28], [0.27, 1.0, 0.28], 0.035, 0.035, 11, K); m.seg([-0.31, 0.92, 0], [-0.08, 0.92, 0], 0.13, 0.05, 12, [0.05, 0.04, 0.04]);
    };
    var personInto = function (m, seated) {
      if (!seated) {
        m.seg([0, 0.02, 0.1], [0, 0.92, 0.1], 0.13, 0.15, 1); m.seg([0, 0.02, -0.1], [0, 0.92, -0.1], 0.13, 0.15, 2);
        m.seg([0.04, 0.0, 0.1], [0.04, 0.09, 0.1], 0.11, 0.26, 1); m.seg([0.04, 0.0, -0.1], [0.04, 0.09, -0.1], 0.11, 0.26, 2);
        m.seg([0, 0.9, 0], [0, 1.46, 0], 0.38, 0.23, 0); m.seg([0, 1.42, 0.25], [0.02, 0.86, 0.27], 0.09, 0.1, 3); m.seg([0, 1.42, -0.25], [0.02, 0.86, -0.27], 0.09, 0.1, 4);
        m.seg([0, 1.46, 0], [0, 1.53, 0], 0.1, 0.1, 5); m.seg([0, 1.52, 0], [0, 1.74, 0], 0.17, 0.2, 5); m.seg([-0.02, 1.66, 0], [-0.02, 1.77, 0], 0.19, 0.22, 6);
      } else {
        m.seg([-0.2, 0.95, 0], [0.0, 1.5, 0], 0.36, 0.22, 0, null, [0, 0, 1]);
        m.seg([0.0, 1.5, 0], [0.04, 1.56, 0], 0.1, 0.1, 5); m.seg([0.04, 1.55, 0], [0.08, 1.76, 0], 0.17, 0.2, 5); m.seg([0.05, 1.68, 0], [0.06, 1.79, 0], 0.19, 0.22, 6);
        m.seg([-0.03, 1.44, 0.22], [0.27, 1.0, 0.25], 0.08, 0.09, 3); m.seg([-0.03, 1.44, -0.22], [0.27, 1.0, -0.25], 0.08, 0.09, 4);
        m.seg([-0.18, 0.95, 0.1], [0.05, 0.62, 0.1], 0.13, 0.14, 1); m.seg([0.05, 0.62, 0.1], [-0.04, 0.22, 0.12], 0.11, 0.12, 1);
        m.seg([-0.18, 0.95, -0.1], [0.12, 0.7, -0.1], 0.13, 0.14, 2); m.seg([0.12, 0.7, -0.1], [-0.06, 0.38, -0.12], 0.11, 0.12, 2);
      }
    };
    var tableInto = function (m) {
      var W = [0.2, 0.2, 0.21], T = [0.5, 0.38, 0.24];
      m.seg([0, 0.72, 0], [0, 0.76, 0], 0.7, 0.7, 20, T); m.seg([0, 0, 0], [0, 0.72, 0], 0.05, 0.05, 20, W); m.seg([0, 0.01, 0], [0, 0.03, 0], 0.45, 0.45, 20, W);
      [[0.62, 0], [-0.62, 0]].forEach(function (c, i) {
        var sx = c[0] > 0 ? 1 : -1;
        m.seg([c[0], 0.45, -0.2], [c[0], 0.45, 0.2], 0.42, 0.04, 20, W, [1, 0, 0]);
        m.seg([c[0] + sx * 0.21, 0.45, 0], [c[0] + sx * 0.24, 0.9, 0], 0.04, 0.4, 20, W);
        [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(function (l) { m.seg([c[0] + l[0], 0, l[1]], [c[0] + l[0], 0.45, l[1]], 0.03, 0.03, 20, W); });
      });
    };
    var parasolInto = function (m) {
      m.seg([0, 0, 0], [0, 2.35, 0], 0.05, 0.05, 20, [0.85, 0.83, 0.78]); m.seg([0, 0, 0], [0, 0.08, 0], 0.5, 0.5, 20, [0.25, 0.25, 0.26]);
      for (var i = 0; i < 8; i++) { var a0 = i / 8 * 6.2832, a1 = (i + 1) / 8 * 6.2832, R = 1.45; m.tri([0, 2.55, 0], [Math.cos(a1) * R, 2.15, Math.sin(a1) * R], [Math.cos(a0) * R, 2.15, Math.sin(a0) * R], 21); m.seg([Math.cos(a0) * R, 2.15, Math.sin(a0) * R], [Math.cos(a1) * R, 2.15, Math.sin(a1) * R], 0.02, 0.2, 21, null, [0, 1, 0]); }
    };
    var build = function (fill) { var m = new Mesh(); fill(m); return m; };
    var blob = function (m) { var q = [[-0.8, 0.12, -0.45], [0.8, 0.12, -0.45], [0.8, 0.12, 0.45], [-0.8, 0.12, 0.45]]; m.tri(q[0], q[2], q[1], 30); m.tri(q[0], q[3], q[2], 30); };
    var kinds = { blob: build(blob), bike: build(bikeInto), walker: build(function (m) { personInto(m, false); }), cyclist: build(function (m) { bikeInto(m); personInto(m, true); }), bikeFar: build(bikeFar), table: build(tableInto), parasol: build(parasolInto) };
    // one VAO per kind: the mesh, then instance attributes (x, y, z, heading) and (phase, scale, seed, lean)
    this.life = {};
    Object.keys(kinds).forEach(function (k) {
      var m = kinds[k], v = gl.createVertexArray(); gl.bindVertexArray(v);
      [[m.p, 3], [m.n, 3], [m.c, 4]].forEach(function (a, i) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a[0]), gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, a[1], gl.FLOAT, false, 0, 0); });
      var ib = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, ib);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(3, 1);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(4, 1);
      gl.bindVertexArray(null);
      self.life[k] = { vao: v, count: m.p.length / 3, buf: ib, n: 0, data: null, mesh: m };
    });
    // the blob reads the walkers' and cyclists' instances: one VAO for each
    ['walker', 'cyclist'].forEach(function (k) {
      var m = kinds.blob, v = gl.createVertexArray(); gl.bindVertexArray(v);
      [[m.p, 3], [m.n, 3], [m.c, 4]].forEach(function (a, i) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a[0]), gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, a[1], gl.FLOAT, false, 0, 0); });
      gl.bindBuffer(gl.ARRAY_BUFFER, self.life[k].buf);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(3, 1);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(4, 1);
      gl.bindVertexArray(null); self.life[k].blob = { vao: v, count: 6 };
    });
    var put = function (k, rows) {
      var L = self.life[k], d = new Float32Array(rows.length * 8); rows.forEach(function (r, i) { d.set(r, i * 8); }); L.all = d; L.data = new Float32Array(d.length); L.n = 0; L.nf = 0; gl.bindBuffer(gl.ARRAY_BUFFER, L.buf); gl.bufferData(gl.ARRAY_BUFFER, d.byteLength, gl.DYNAMIC_DRAW);
      // the far copy: its own instance buffer, the bike's plain mesh
      var m = k === 'bike' ? kinds.bikeFar : kinds[k], v = gl.createVertexArray(); gl.bindVertexArray(v);
      [[m.p, 3], [m.n, 3], [m.c, 4]].forEach(function (a, i) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a[0]), gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, a[1], gl.FLOAT, false, 0, 0); });
      var fb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, fb); gl.bufferData(gl.ARRAY_BUFFER, d.byteLength, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(3, 1);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(4, 1);
      gl.bindVertexArray(null); L.far = { vao: v, count: m.p.length / 3, buf: fb, data: new Float32Array(d.length) };
    };
    put('bike', (BK.x || []).map(function (x, i) { var X = +x, Z = +BK.z[i]; return [X, self.walkGround(X, Z), Z, +BK.a[i], 0, 0.97 + 0.06 * +BK.s[i], +BK.s[i], +BK.lean[i]]; }));
    var T = (TR.k || []).map(function (k, i) { var X = +TR.x[i], Z = +TR.z[i]; return [k, [X, self.walkGround(X, Z), Z, +TR.a[i], 0, 1, +TR.s[i], 0]]; });
    put('table', T.filter(function (t) { return t[0] === 'table'; }).map(function (t) { return t[1]; }));
    put('parasol', T.filter(function (t) { return t[0] === 'parasol'; }).map(function (t) { return t[1]; }));
    // the paths, and which path ends meet
    var paths = (PA.v || []).map(function (v, i) {
      var P = String(v).split(' ').map(function (q) { return q.split(',').map(Number); }), cum = [0];
      for (var j = 1; j < P.length; j++) cum.push(cum[j - 1] + Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]));
      return { P: P, cum: cum, L: cum[cum.length - 1], k: String(PA.k[i]) };
    });
    var ends = {}, key = function (p) { return Math.round(p[0] / 3) + ',' + Math.round(p[1] / 3); };
    paths.forEach(function (p, i) { [[0, p.P[0]], [1, p.P[p.P.length - 1]]].forEach(function (e) { (ends[key(e[1])] = ends[key(e[1])] || []).push([i, e[0]]); }); });
    this.paths = paths; this.pathEnds = ends; this.pathKey = key;
    var rnd = (function () { var s = 12345; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
    var pick = function (kind) { var c = paths.filter(function (p) { return kind === 'any' || p.k === kind; }), tot = c.reduce(function (a, p) { return a + p.L; }, 0), r = rnd() * tot; for (var i = 0; i < c.length; i++) { r -= c[i].L; if (r <= 0) return paths.indexOf(c[i]); } return paths.indexOf(c[0]); };
    this.agents = []; var people = 0;
    for (var i = 0; i < 520 * people; i++) { var pi = pick('any'); this.agents.push({ k: 'walker', p: pi, s: rnd() * paths[pi].L, dir: rnd() < 0.5 ? 1 : -1, v: 1.05 + rnd() * 0.5, off: (rnd() - 0.5) * 3.2, ph: rnd() * 6.28, seed: rnd(), sc: 0.92 + rnd() * 0.14 }); }
    for (i = 0; i < 110 * people; i++) { pi = pick('cycle'); this.agents.push({ k: 'cyclist', p: pi, s: rnd() * paths[pi].L, dir: rnd() < 0.5 ? 1 : -1, v: 3.8 + rnd() * 2.0, off: 0.9 + rnd() * 0.7, ph: rnd() * 6.28, seed: rnd(), sc: 0.95 + rnd() * 0.08 }); }
    this.lifeRnd = rnd;
    ['walker', 'cyclist'].forEach(function (k) { var L = self.life[k]; L.data = new Float32Array(self.agents.length * 8); gl.bindBuffer(gl.ARRAY_BUFFER, L.buf); gl.bufferData(gl.ARRAY_BUFFER, L.data.byteLength, gl.DYNAMIC_DRAW); });
  },
  // still things in the street: near ones whole, far ones plain, the rest (behind, or past far) not at all
  cullLife: function (L, F, nearD, farD) {
    if (!L.all) return;
    var a = L.all, e = F.eye, pl = F.planes, n = 0, f = 0, gl = this.gl;
    for (var i = 0; i < a.length; i += 8) {
      var x = a[i], y = a[i + 1] + 1, z = a[i + 2], d = Math.hypot(x - e[0], z - e[2]); if (d > farD) continue;
      var out = false; for (var p = 0; p < 6 && !out; p++) { var P = pl[p]; if (P[0] * x + P[1] * y + P[2] * z + P[3] < -1.6 * Math.hypot(P[0], P[1], P[2])) out = true; }
      if (out) continue;
      if (d < nearD) { L.data.set(a.subarray(i, i + 8), n * 8); n++; } else { L.far.data.set(a.subarray(i, i + 8), f * 8); f++; }
    }
    L.n = n; L.nf = f;
    if (n) { gl.bindBuffer(gl.ARRAY_BUFFER, L.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, L.data, 0, n * 8); }
    if (f) { gl.bindBuffer(gl.ARRAY_BUFFER, L.far.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, L.far.data, 0, f * 8); }
  },
  stepLife: function (dt) {
    var gl = this.gl, self = this, paths = this.paths, out = { walker: [], cyclist: [] };
    if (!this.agents) return;
    this.agents.forEach(function (a) {
      var p = paths[a.p];
      a.s += a.v * dt * a.dir;
      if (a.s < 0 || a.s > p.L) {
        // carry on along another path that meets this end, else turn back
        var end = a.s < 0 ? p.P[0] : p.P[p.P.length - 1], next = (self.pathEnds[self.pathKey(end)] || []).filter(function (e) { return e[0] !== a.p && (a.k === 'walker' || paths[e[0]].k === 'cycle'); });
        if (next.length) { var e = next[Math.floor(self.lifeRnd() * next.length)]; a.p = e[0]; p = paths[a.p]; a.dir = e[1] === 0 ? 1 : -1; a.s = e[1] === 0 ? 0.01 : p.L - 0.01; }
        else { a.dir = -a.dir; a.s = Math.max(0, Math.min(p.L, a.s)); }
      }
      var j = 1; while (j < p.cum.length - 1 && p.cum[j] < a.s) j++;
      var A = p.P[j - 1], B = p.P[j], f = (a.s - p.cum[j - 1]) / ((p.cum[j] - p.cum[j - 1]) || 1);
      var dx = (B[0] - A[0]) * a.dir, dz = (B[1] - A[1]) * a.dir, dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      // keep to the right of the way, but out of walls and water
      var off = a.k === 'cyclist' ? a.off : a.off * a.dir, x = A[0] + (B[0] - A[0]) * f, z = A[1] + (B[1] - A[1]) * f;
      var rx = -dz, rz = dx, o = off; while (Math.abs(o) > 0.2 && self.blocked(x + rx * o, z + rz * o)) o *= 0.5;
      x += rx * o; z += rz * o;
      a.ph += dt * a.v * (a.k === 'walker' ? 3.6 : 1.6);
      out[a.k].push(x, self.walkGround(x, z), z, Math.atan2(dz, dx), a.ph, a.sc, a.seed, 0);
    });
    ['walker', 'cyclist'].forEach(function (k) { var L = self.life[k]; L.n = out[k].length / 8; L.data.set(out[k]); gl.bindBuffer(gl.ARRAY_BUFFER, L.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, L.data, 0, out[k].length); });
  },
  // CC0 materials (ambientCG): a colour and a normal map per layer, in two texture arrays
  materials: function (T) {
    var gl = this.gl, self = this, N = 512, layers = 0, parts = {};
    (T.L || []).forEach(function (L, j) { L = +L; layers = Math.max(layers, L + 1); var key = L + T.k[j]; (parts[key] = parts[key] || []).push([+T.i[j], String(T.b64[j])]); });
    var mk = function (fmt) { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, fmt, N, N, Math.max(1, layers)); return t; };
    this.matC = mk(gl.SRGB8_ALPHA8); this.matN = mk(gl.RGBA8); this.matReady = 0;
    var keys = Object.keys(parts), left = keys.length, an = gl.getExtension('EXT_texture_filter_anisotropic');
    keys.forEach(function (key) {
      var img = new Image(), L = parseInt(key, 10), isN = key.slice(-1) === 'n';
      img.onload = function () {
        var t = isN ? self.matN : self.matC; gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, L, N, N, 1, gl.RGBA, gl.UNSIGNED_BYTE, img);
        if (--left === 0) [self.matC, self.matN].forEach(function (t) {
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
          gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
          if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
          self.matReady = 1;
        });
      };
      img.src = 'data:image/jpeg;base64,' + parts[key].sort(function (a, b) { return a[0] - b[0]; }).map(function (q) { return q[1]; }).join('');
    });
  },
  // soft shadow on the ground where it meets a wall: the footprints, blurred
  // ---- one look per roof: clay pantile or slate, and how light, from the photo averaged over that building's own roof ----
  roofLook: function (img) {
    var gl = this.gl, N = this.buildings.length, W = Math.max(1, N), u8 = new Uint8Array(W * 8);
    if (img) {
      var cv = document.createElement('canvas'); cv.width = SIZE; cv.height = SIZE; var c2 = cv.getContext('2d', { willReadFrequently: true });
      c2.drawImage(img, 0, 0, SIZE, SIZE); var px = c2.getImageData(0, 0, SIZE, SIZE).data, CB = this.cellB;
      var lin = new Float32Array(256); for (var i = 0; i < 256; i++) { var c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
      var acc = new Float64Array(N * 4);
      for (i = 0; i < SIZE * SIZE; i++) { var b = CB[i]; if (b < 0) continue; acc[b * 4] += lin[px[i * 4]]; acc[b * 4 + 1] += lin[px[i * 4 + 1]]; acc[b * 4 + 2] += lin[px[i * 4 + 2]]; acc[b * 4 + 3]++; }
      for (b = 0; b < N; b++) {
        var n = acc[b * 4 + 3]; if (!n) continue;
        var r = acc[b * 4] / n, g = acc[b * 4 + 1] / n, bl = acc[b * 4 + 2] / n, L = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
        var red = r - bl * 1.05 > 0.004 && !this.buildings[b].stone;
        u8[b * 4] = red ? 255 : 0; u8[b * 4 + 1] = Math.round(Math.min(1, L / 0.4) * 255); u8[b * 4 + 3] = 255;
        // second row: the roof's mean colour (square-root encoded), for flat roofs
        var o2 = (W + b) * 4; u8[o2] = Math.round(Math.sqrt(Math.min(1, r)) * 255); u8[o2 + 1] = Math.round(Math.sqrt(Math.min(1, g)) * 255); u8[o2 + 2] = Math.round(Math.sqrt(Math.min(1, bl)) * 255); u8[o2 + 3] = 255;
      }
    }
      // the ring that hides a gone building's overhanging roof in the photo takes the ground just beyond it: red paving, grey, or garden (bare earth)
      var A8 = this.aoU8, Y0 = this.yrCell, YR = this.yrRing;
      if (A8 && img) {
        for (var z = 0; z < SIZE; z++) for (var x = 0; x < SIZE; x++) { var k = z * SIZE + x; if (Y0[k] || !YR[k]) continue;
          var sr = 0, sg = 0, sb = 0, sn = 0;
          for (var dz = -4; dz <= 4; dz++) for (var dx = -4; dx <= 4; dx++) { var zz = z + dz, xx = x + dx; if (zz < 0 || xx < 0 || zz >= SIZE || xx >= SIZE) continue; var q = zz * SIZE + xx; if (YR[q] || Y0[q]) continue; sr += lin[px[q * 4]]; sg += lin[px[q * 4 + 1]]; sb += lin[px[q * 4 + 2]]; sn++; }
          var kind = 0; if (sn) { sr /= sn; sg /= sn; sb /= sn; kind = sg - Math.max(sr, sb) * 1.05 > 0 ? 200 : sr > sb * 1.12 ? 100 : 0; }
          A8[k * 4 + 3] = kind; }
        gl.bindTexture(gl.TEXTURE_2D, this.aoTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, A8); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      }
    if (!this.roofTex) this.roofTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.roofTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, u8);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  },
  groundAO: function () {
    var gl = this.gl, a = new Float32Array(SIZE * SIZE), b = new Float32Array(SIZE * SIZE), o = this.occ, R = 3;
    for (var i = 0; i < a.length; i++) a[i] = o[i];
    for (var pass = 0; pass < 2; pass++) {
      for (var z = 0; z < SIZE; z++) { var acc = 0; for (var x = -R; x < SIZE + R; x++) { if (x + R < SIZE) acc += a[z * SIZE + x + R]; if (x - R - 1 >= 0) acc -= a[z * SIZE + x - R - 1]; if (x >= 0 && x < SIZE) b[z * SIZE + x] = acc / (2 * R + 1); } }
      for (x = 0; x < SIZE; x++) { acc = 0; for (z = -R; z < SIZE + R; z++) { if (z + R < SIZE) acc += b[(z + R) * SIZE + x]; if (z - R - 1 >= 0) acc -= b[(z - R - 1) * SIZE + x]; if (z >= 0 && z < SIZE) a[z * SIZE + x] = acc / (2 * R + 1); } }
    }
    // second channel: the tree crowns, a soft disc each, where the photo shows leaves rather than paving
    var cn = new Float32Array(SIZE * SIZE);
    (this.crowns || []).forEach(function (c) {
      var R = c[2] * 0.95 + 1, cx = c[0] + HALF, cz = c[1] + HALF;
      for (var zz = Math.max(0, Math.floor(cz - R)); zz <= Math.min(SIZE - 1, Math.ceil(cz + R)); zz++) for (var xx = Math.max(0, Math.floor(cx - R)); xx <= Math.min(SIZE - 1, Math.ceil(cx + R)); xx++) {
        var d = Math.hypot(xx + 0.5 - cx, zz + 0.5 - cz), v = Math.max(0, Math.min(1, (R - d) / 1.5)); if (v > cn[zz * SIZE + xx]) cn[zz * SIZE + xx] = v;
      }
    });
    // third channel: the year of the earliest building on each metre (0 none), so the photo's roofs can go when the slider goes back past it
    var YC = new Uint16Array(this.yrCell), Y0 = this.yrCell;
    for (var z = 0; z < SIZE; z++) for (var x = 0; x < SIZE; x++) { if (Y0[z * SIZE + x]) continue; var best = 0;
      for (var dz = -2; dz <= 2; dz++) for (var dx = -2; dx <= 2; dx++) { var zz = z + dz, xx = x + dx; if (zz < 0 || xx < 0 || zz >= SIZE || xx >= SIZE || dx * dx + dz * dz > 5) continue; var q = Y0[zz * SIZE + xx]; if (q && (!best || q < best)) best = q; }
      YC[z * SIZE + x] = best; }
    var u8 = new Uint8Array(SIZE * SIZE * 4); for (i = 0; i < SIZE * SIZE; i++) { u8[i * 4] = Math.round(Math.min(1, a[i]) * 255); u8[i * 4 + 1] = Math.round(cn[i] * 255); u8[i * 4 + 2] = YC[i] ? Math.max(1, Math.min(255, Math.ceil((YC[i] - 1000) / 4.1) + 1)) : 0; u8[i * 4 + 3] = Y0[i] ? 255 : 0; }
    this.aoU8 = u8; this.yrRing = YC;
    var t = this.aoTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SIZE, SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, u8); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  },
  // ---- street detail: doors, gables, cornices, pipes, lamps, bollards, benches, boats; bridges ----
  readProps: function (P, BR) {
    var pos = [], nor = [], col = [], self = this;
    var curYr = 0, push = function (p, n, c) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); col.push(c[0], c[1], c[2], Math.min(c[3] || 0, 0.99) + curYr); };
    // street furniture has no year of its own: gas lamps from the 1860s, benches from 1900, bollards from the 1960s
    var FURN = { lamp: 1860, bench: 1900, bollard: 1960 };
    var quad = function (a, b, c, d, n, k) { push(a, n, k); push(b, n, k); push(c, n, k); push(a, n, k); push(c, n, k); push(d, n, k); };
    // a box: centre c, horizontal unit u (length), outward unit n (depth), half sizes along u, up and n
    var box = function (c, u, n, hu, hy, hn, k) {
      var P = function (su, sy, sn) { return [c[0] + u[0] * hu * su + n[0] * hn * sn, c[1] + hy * sy, c[2] + u[1] * hu * su + n[1] * hn * sn]; };
      var U = [u[0], 0, u[1]], N = [n[0], 0, n[1]];
      quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), N, k);
      quad(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), [-N[0], 0, -N[2]], k);
      quad(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), U, k);
      quad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), [-U[0], 0, -U[2]], k);
      quad(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), [0, 1, 0], k);
    };
    // a slab under a sloping line a→b on a wall: thickness t down, depth d out from the wall plane
    var slab = function (a, b, n, t, d, k) {
      var o = function (p, dy, dn) { return [p[0] + n[0] * dn, p[1] + dy, p[2] + n[1] * dn]; };
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], L = Math.hypot(ux, uy, uz) || 1;
      var up = [-uy * ux / L / L, 1 - uy * uy / L / L, -uy * uz / L / L], ul = Math.hypot(up[0], up[1], up[2]) || 1; up = [up[0] / ul, up[1] / ul, up[2] / ul];
      quad(o(a, -t, d), o(b, -t, d), o(b, 0, d), o(a, 0, d), [n[0], 0, n[1]], k);
      quad(o(a, 0, d), o(b, 0, d), o(b, 0, -0.02), o(a, 0, -0.02), up, k);
      quad(o(a, -t, -0.02), o(b, -t, -0.02), o(b, -t, d), o(a, -t, d), [0, -1, 0], k);
    };
    var prism = function (x, y, z, r, h, s, k, r2) {
      r2 = r2 == null ? r : r2;
      for (var i = 0; i < s; i++) {
        var a0 = i / s * 6.2832, a1 = (i + 1) / s * 6.2832, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1), nm = [Math.cos((a0 + a1) / 2), 0, Math.sin((a0 + a1) / 2)];
        quad([x + c0 * r, y, z + s0 * r], [x + c1 * r, y, z + s1 * r], [x + c1 * r2, y + h, z + s1 * r2], [x + c0 * r2, y + h, z + s0 * r2], nm, k);
        push([x, y + h, z], [0, 1, 0], k); push([x + c1 * r2, y + h, z + s1 * r2], [0, 1, 0], k); push([x + c0 * r2, y + h, z + s0 * r2], [0, 1, 0], k);
      }
    };
    var hash = function (n) { var x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
    var DOORS = [[0.06, 0.17, 0.11], [0.05, 0.05, 0.06], [0.36, 0.07, 0.06], [0.07, 0.11, 0.24], [0.30, 0.17, 0.08], [0.42, 0.42, 0.40], [0.10, 0.22, 0.22]];
    var HULLS = [[0.07, 0.17, 0.12], [0.08, 0.12, 0.26], [0.85, 0.84, 0.80], [0.32, 0.10, 0.07], [0.06, 0.06, 0.07], [0.55, 0.38, 0.22]];
    var n = (P.kind || []).length, counts = {};
    for (var i = 0; i < n; i++) {
      var kind = P.kind[i], x = +P.x[i], z = +P.z[i], y = +P.y[i], a = +P.a[i], L = +P.l[i], h = +P.h[i], s = +P.s[i], o = +P.o[i], yr = +P.yr[i] || 0; curYr = yr || FURN[kind] || 0;
      counts[kind] = (counts[kind] || 0) + 1;
      var u = [Math.cos(a), Math.sin(a)], nn = [Math.cos(o), Math.sin(o)];
      if (kind === 'cornice') {
        var cream = yr && yr < 1940 ? [0.84, 0.82, 0.76] : [0.50, 0.50, 0.49];
        var c0 = [x + u[0] * L / 2 + nn[0] * 0.14, y - 0.2, z + u[1] * L / 2 + nn[1] * 0.14];
        box(c0, u, nn, L / 2 + 0.05, 0.2, 0.16, cream);
        box([c0[0] + nn[0] * 0.02, y - 0.47, c0[2] + nn[1] * 0.02], u, nn, L / 2, 0.06, 0.1, [0.08, 0.08, 0.08]);
      } else if (kind === 'gable') {
        var tops = String(P.p[i]).split(' ').map(Number), m = tops.length, step = yr && yr < 1700 && s < 0.85;
        var brick = [0.38, 0.16, 0.10], stone = [0.80, 0.77, 0.70];
        for (var k = 0; k < m; k++) {
          var s0 = k / m * L, s1 = (k + 1) / m * L, t = tops[k];
          if (t < y + 0.4) continue;
          if (step) {
            var st = y + Math.ceil((t - y) / 0.8) * 0.8 + 0.15;
            var cc = [x + u[0] * (s0 + s1) / 2 + nn[0] * 0.08, (t - 0.6 + st) / 2, z + u[1] * (s0 + s1) / 2 + nn[1] * 0.08];
            box(cc, u, nn, (s1 - s0) / 2 + 0.01, (st - t + 0.6) / 2, 0.16, brick);
            box([cc[0], st + 0.04, cc[2]], u, nn, (s1 - s0) / 2 + 0.06, 0.04, 0.2, stone);
          } else {
            var tn = k + 1 < m ? tops[k + 1] : t, A = [x + u[0] * s0, t + 0.18, z + u[1] * s0], B = [x + u[0] * s1, Math.max(tn, y) + 0.18, z + u[1] * s1];
            slab(A, B, nn, 0.3, 0.12, yr && yr < 1880 ? stone : [0.55, 0.53, 0.50]);
          }
        }
        var top = Math.max.apply(null, tops), ki = tops.indexOf(top), sx = (ki + 0.5) / m * L;
        if (yr && yr < 1800) prism(x + u[0] * sx + nn[0] * 0.08, top + 0.15, z + u[1] * sx + nn[1] * 0.08, 0.08, 0.7, 6, stone, 0.02);
      } else if (kind === 'pipe') {
        prism(x + nn[0] * 0.09, y, z + nn[1] * 0.09, 0.05, h, 6, [0.17, 0.18, 0.19]);
      } else if (kind === 'door') {
        var f = nn, uu = [-f[1], f[0]], old = yr && yr < 1900, leaf = DOORS[Math.min(DOORS.length - 1, Math.floor(s * DOORS.length))];
        var frame = old ? [0.86, 0.84, 0.78] : [0.16, 0.16, 0.17];
        box([x + f[0] * 0.03, y + (h + 0.3) / 2, z + f[1] * 0.03], uu, f, 0.64, (h + 0.3) / 2, 0.05, frame);
        box([x + f[0] * 0.07, y + 0.15 + h * 0.42, z + f[1] * 0.07], uu, f, 0.48, h * 0.42, 0.025, leaf);
        // panels on old doors: a lighter inset in the leaf's own colour
        if (old) { box([x + f[0] * 0.1, y + 0.15 + h * 0.6, z + f[1] * 0.1], uu, f, 0.34, h * 0.16, 0.01, leaf.map(function (q) { return q * 1.35; })); box([x + f[0] * 0.1, y + 0.15 + h * 0.24, z + f[1] * 0.1], uu, f, 0.34, h * 0.14, 0.01, leaf.map(function (q) { return q * 1.35; })); }
        if (old) box([x + f[0] * 0.07, y + 0.15 + h * 0.84 + (h * 0.16 + 0.12) / 2, z + f[1] * 0.07], uu, f, 0.48, (h * 0.16 + 0.12) / 2, 0.025, [0.05, 0.06, 0.07, 0.8]);
        box([x + f[0] * 0.24, y + 0.08, z + f[1] * 0.24], uu, f, 0.7, 0.08, 0.2, [0.52, 0.52, 0.50]);
        // the house's bell and number plate: a small bright brass dot
        box([x + f[0] * 0.08 + uu[0] * 0.56, y + 1.25, z + f[1] * 0.08 + uu[1] * 0.56], uu, f, 0.03, 0.05, 0.015, [0.75, 0.6, 0.3]);
      } else if (kind === 'lamp') {
        (self.lamps || (self.lamps = [])).push([x, y + 4.1, z]);
        var k2 = [0.05, 0.06, 0.06];
        prism(x, y, z, 0.13, 0.55, 8, k2, 0.08); prism(x, y + 0.55, z, 0.055, 3.25, 6, k2, 0.045);
        prism(x, y + 3.8, z, 0.09, 0.1, 6, k2, 0.17);
        prism(x, y + 3.9, z, 0.17, 0.42, 4, [0.95, 0.88, 0.70, 1.0], 0.22);
        prism(x, y + 4.32, z, 0.26, 0.22, 4, k2, 0.03);
      } else if (kind === 'bollard') {
        prism(x, y, z, 0.075, 0.85, 8, [0.24, 0.07, 0.05], 0.07); prism(x, y + 0.85, z, 0.075, 0.06, 8, [0.30, 0.10, 0.07], 0.02);
      } else if (kind === 'bench') {
        var fb = [Math.cos(a), Math.sin(a)], ub = [-fb[1], fb[0]], wood = [0.42, 0.28, 0.16], iron = [0.06, 0.07, 0.07];
        box([x, y + 0.45, z], ub, fb, 0.9, 0.035, 0.22, wood);
        box([x - fb[0] * 0.22, y + 0.78, z - fb[1] * 0.22], ub, fb, 0.9, 0.18, 0.025, wood);
        [-0.75, 0.75].forEach(function (q) { box([x + ub[0] * q, y + 0.22, z + ub[1] * q], ub, fb, 0.03, 0.22, 0.22, iron); });
      } else if (kind === 'boat') {
        var ua = [Math.cos(a), Math.sin(a)], va = [-ua[1], ua[0]], W = Math.min(1.9, Math.max(1.3, L * 0.21)), hull = HULLS[Math.min(HULLS.length - 1, Math.floor(s * HULLS.length))];
        var st = [], NS = 9;
        for (var j = 0; j <= NS; j++) {
          var tt = j / NS * 2 - 1, w = W / 2 * Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, tt), 2.2)), 0.6) * (tt < -0.85 ? 0.85 + (tt + 1) : 1);
          var cx = x + ua[0] * tt * L / 2, cz = z + ua[1] * tt * L / 2, top = y + 0.42 + Math.max(0, tt) * 0.22, bot = y - 0.25;
          st.push({ t: [cx + va[0] * w, top, cz + va[1] * w], m: [cx + va[0] * w * 0.92, y + 0.05, cz + va[1] * w * 0.92], k: [cx, bot, cz], m2: [cx - va[0] * w * 0.92, y + 0.05, cz - va[1] * w * 0.92], t2: [cx - va[0] * w, top, cz - va[1] * w], w: w, top: top, cx: cx, cz: cz });
        }
        for (j = 0; j < NS; j++) {
          var A1 = st[j], B1 = st[j + 1];
          quad(A1.m, B1.m, B1.t, A1.t, [va[0], 0.2, va[1]], hull); quad(B1.t2, A1.t2, A1.m2, B1.m2, [-va[0], 0.2, -va[1]], hull);
          quad(A1.k, B1.k, B1.m, A1.m, [va[0] * 0.6, -0.8, va[1] * 0.6], hull); quad(B1.m2, A1.m2, A1.k, B1.k, [-va[0] * 0.6, -0.8, -va[1] * 0.6], hull);
          // the floor, and a varnished rail along each side
          var fl = y + 0.22; quad([A1.cx - va[0] * A1.w * 0.85, fl, A1.cz - va[1] * A1.w * 0.85], [B1.cx - va[0] * B1.w * 0.85, fl, B1.cz - va[1] * B1.w * 0.85], [B1.cx + va[0] * B1.w * 0.85, fl, B1.cz + va[1] * B1.w * 0.85], [A1.cx + va[0] * A1.w * 0.85, fl, A1.cz + va[1] * A1.w * 0.85], [0, 1, 0], [0.45, 0.32, 0.2]);
          quad(A1.t, B1.t, [B1.t[0], B1.t[1] + 0.05, B1.t[2]], [A1.t[0], A1.t[1] + 0.05, A1.t[2]], [va[0], 0, va[1]], [0.5, 0.33, 0.18]);
          quad(B1.t2, A1.t2, [A1.t2[0], A1.t2[1] + 0.05, A1.t2[2]], [B1.t2[0], B1.t2[1] + 0.05, B1.t2[2]], [-va[0], 0, -va[1]], [0.5, 0.33, 0.18]);
        }
        quad(st[0].m2, st[0].t2, st[0].t, st[0].m, [-ua[0], 0, -ua[1]], hull);
        // cushions along the sides on an open sloop, a cabin on a bigger boat
        if (L < 7.5) { box([x - ua[0] * L * 0.15, y + 0.36, z - ua[1] * L * 0.15], ua, va, L * 0.28, 0.12, W * 0.34, hash(s * 9) > 0.5 ? [0.75, 0.70, 0.62] : [0.15, 0.25, 0.42]); }
        else { box([x - ua[0] * L * 0.1, y + 0.75, z - ua[1] * L * 0.1], ua, va, L * 0.2, 0.42, W * 0.36, [0.82, 0.80, 0.74]); box([x - ua[0] * L * 0.1, y + 0.85, z - ua[1] * L * 0.1], ua, va, L * 0.205, 0.12, W * 0.365, [0.08, 0.10, 0.12, 0.5]); }
      }
    }
    curYr = 0;
    this.propMesh = this.tiled([{ data: new Float32Array(pos), size: 3 }, { data: new Float32Array(nor), size: 3 }, { data: new Float32Array(col), size: 4 }], null, 0.5);
    this.propCounts = counts;
    // bridges: decks at the surface model's height, walkable; sides and parapets in brick
    var dp = [], dn = [], qp = [], qn = [], g = this.grid;
    this.deck = new Float32Array(g.n * g.n);
    (BR.y || []).forEach(function (y0, bi) {
      var Y = +y0, V = String(BR.v[bi]).split(' ').map(function (q) { return q.split(',').map(Number); }), T = String(BR.t[bi]).split(' ').map(function (q) { return q.split(',').map(Number); });
      T.forEach(function (t) { [t[0], t[2], t[1]].forEach(function (k) { dp.push(V[k][0], Y, V[k][1]); dn.push(0, 1, 0); }); });
      var ar = 0; for (var k = 0; k < V.length; k++) { var p = V[k], q = V[(k + 1) % V.length]; ar += p[0] * q[1] - q[0] * p[1]; }
      for (k = 0; k < V.length; k++) {
        var p = V[k], q = V[(k + 1) % V.length], ex = q[0] - p[0], ez = q[1] - p[1], Ln = Math.hypot(ex, ez); if (Ln < 0.3) continue;
        var nx = (ar > 0 ? ez : -ez) / Ln, nz = (ar > 0 ? -ex : ex) / Ln;
        var add = function (a, b, c, d, nm) { [a, b, c, a, c, d].forEach(function (v) { qp.push(v[0], v[1], v[2]); qn.push(nm[0], nm[1], nm[2]); }); };
        add([p[0], Y - 0.9, p[1]], [q[0], Y - 0.9, q[1]], [q[0], Y, q[1]], [p[0], Y, p[1]], [nx, 0, nz]);
        // a parapet where the edge looks out over water
        var mx = (p[0] + q[0]) / 2 + nx * 1.5, mz = (p[1] + q[1]) / 2 + nz * 1.5, cc = Math.round((mx - g.x0) / g.dx), rr = Math.round((mz - g.z0) / g.dx);
        if (g.w[rr] && g.w[rr].charAt(cc) === '1') {
          var o1 = [p[0] + nx * 0.02, p[1] + nz * 0.02], o2 = [q[0] + nx * 0.02, q[1] + nz * 0.02], i1 = [p[0] - nx * 0.3, p[1] - nz * 0.3], i2 = [q[0] - nx * 0.3, q[1] - nz * 0.3];
          add([o1[0], Y, o1[1]], [o2[0], Y, o2[1]], [o2[0], Y + 0.95, o2[1]], [o1[0], Y + 0.95, o1[1]], [nx, 0, nz]);
          add([i2[0], Y, i2[1]], [i1[0], Y, i1[1]], [i1[0], Y + 0.95, i1[1]], [i2[0], Y + 0.95, i2[1]], [-nx, 0, -nz]);
          add([o1[0], Y + 0.95, o1[1]], [o2[0], Y + 0.95, o2[1]], [i2[0], Y + 0.95, i2[1]], [i1[0], Y + 0.95, i1[1]], [0, 1, 0]);
        }
      }
      // the deck's height for every bridge cell under it
      for (var r = 0; r < g.n; r++) for (var c = 0; c < g.n; c++) {
        if (g.w[r].charAt(c) !== '2' || self.deck[r * g.n + c]) continue;
        var px = g.x0 + c * g.dx, pz = g.z0 + r * g.dx, inside = false;
        for (var a1 = 0, b1 = V.length - 1; a1 < V.length; b1 = a1++) if ((V[a1][1] > pz) !== (V[b1][1] > pz) && px < (V[b1][0] - V[a1][0]) * (pz - V[a1][1]) / (V[b1][1] - V[a1][1]) + V[a1][0]) inside = !inside;
        if (inside) self.deck[r * g.n + c] = Y;
      }
    });
    this.deckMesh = this.vao([{ data: new Float32Array(dp), size: 3 }, { data: new Float32Array(dn), size: 3 }]);
    this.bridgeSides = this.vao([{ data: new Float32Array(qp), size: 3 }, { data: new Float32Array(qn), size: 3 }]);
  },
  support: function (x, z, feet) {
    var s = this.walkGround(x, z); if (feet == null) return s;
    var RH = this.roofH, R = 0.35;
    for (var a = -1; a <= 1; a += 2) for (var b = -1; b <= 1; b += 2) { var k = Math.floor(z + b * R + HALF) * SIZE + Math.floor(x + a * R + HALF); if (this.occ[k] && RH[k] && RH[k] <= feet + 0.6 && RH[k] > s) s = RH[k]; }
    return s;
  },
  // where feet stand: a bridge deck over the water, else the ground
  walkGround: function (x, z) {
    var g = this.grid, c = Math.round((x - g.x0) / g.dx), r = Math.round((z - g.z0) / g.dx);
    if (this.deck && r >= 0 && r < g.n && c >= 0 && c < g.n) { var d = this.deck[r * g.n + c]; if (d) return d; }
    return this.groundAt(x, z);
  },
  // trees: a trunk and a lumpy crown of three or four blobs, one mesh for all
  readTrees: function (T) {
    var pos = [], nor = [], col = [], ex = [], self = this, far = false;
    // each species: crown shape, leaf kind (0 simple, 1 lobed, 2 palmate, 3 pinnate), summer colour, bark (-2 plane's mottled)
    var SP = {
      Tilia: ['ovoid', 0, [0.31, 0.43, 0.13]], Platanus: ['broad', 1, [0.35, 0.45, 0.17], -2], Ulmus: ['vase', 0, [0.22, 0.34, 0.11]], Aesculus: ['dome', 2, [0.18, 0.31, 0.10]],
      Acer: ['ovoid', 1, [0.25, 0.39, 0.12]], Fraxinus: ['open', 3, [0.28, 0.40, 0.14]], Prunus: ['small', 0, [0.27, 0.37, 0.13]], Styphnolobium: ['open', 3, [0.30, 0.43, 0.15]],
      Robinia: ['open', 3, [0.40, 0.50, 0.17]], Quercus: ['broad', 1, [0.22, 0.33, 0.11]], Gleditsia: ['open', 3, [0.58, 0.62, 0.18]], Alnus: ['cone', 0, [0.17, 0.28, 0.10]],
      Liquidambar: ['cone', 1, [0.22, 0.36, 0.12]], Carpinus: ['ovoid', 0, [0.24, 0.37, 0.12]], Fagus: ['dome', 0, [0.24, 0.36, 0.11]], Ailanthus: ['open', 3, [0.30, 0.42, 0.14]],
      Juglans: ['open', 3, [0.26, 0.38, 0.13]], Malus: ['small', 0, [0.26, 0.38, 0.13]], Crataegus: ['small', 0, [0.25, 0.37, 0.12]], Cercis: ['small', 0, [0.28, 0.40, 0.14]], Betula: ['open', 0, [0.33, 0.44, 0.15]],
    };
    var R = 1, rnd = function () { R = (R * 16807) % 2147483647; return R / 2147483647; };
    var push = function (p, n, c, e) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); col.push(c[0], c[1], c[2], c[3]); ex.push(e[0], e[1], e[2], e[3]); };
    // a tapered limb from a (radius ra) to b (radius rb): k-sided, bark uv along it
    var limb = function (a, b, ra, rb, k, c, bark, sw0, sw1) {
      if (far) k = Math.max(3, k - 2);
      var d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]) || 1; d = [d[0] / L, d[1] / L, d[2] / L];
      var up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], s = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], sl = Math.hypot(s[0], s[1], s[2]); s = [s[0] / sl, s[1] / sl, s[2] / sl];
      var u = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]];
      for (var i = 0; i < k; i++) {
        var q = [i / k, (i + 1) / k].map(function (f) { var an = f * 6.2832, cs = Math.cos(an), sn = Math.sin(an); return [s[0] * cs + u[0] * sn, s[1] * cs + u[1] * sn, s[2] * cs + u[2] * sn, f]; });
        var P = function (o, r, n) { return [o[0] + n[0] * r, o[1] + n[1] * r, o[2] + n[2] * r]; };
        var v = [[P(a, ra, q[0]), q[0], 0, sw0], [P(a, ra, q[1]), q[1], 0, sw0], [P(b, rb, q[1]), q[1], L, sw1], [P(b, rb, q[0]), q[0], L, sw1]];
        [0, 1, 2, 0, 2, 3].forEach(function (j) { push(v[j][0], v[j][1], c, [v[j][1][3] * 2, v[j][2] / 1.5, bark, v[j][3]]); });
      }
    };
    // the same trees twice: whole for the near streets, and past 60 m with three bigger cards a clump and no twigs
    var build = function () { pos = []; nor = []; col = []; ex = [];
    (T.x || []).forEach(function (x0, i) {
      var x = +x0, z = +T.z[i], g = self.groundAt(x, z), h = Math.max(3, +T.h[i]), r = Math.max(+T.r[i], h * 0.28), sp = SP[String(T.sp ? T.sp[i] : '')] || ['ovoid', 0, [0.26, 0.38, 0.13]];
      var shape = sp[0], leaf = sp[1], green = (T.purple && +T.purple[i]) ? [0.27, 0.12, 0.13] : sp[2], barkK = sp[3] || -1, yr = T.yr ? +T.yr[i] || 0 : 0;
      R = 1 + i * 7919; rnd(); rnd();
      var hue = [green[0] * (0.78 + 0.16 * rnd()), green[1] * (0.8 + 0.16 * rnd()), green[2] * (0.8 + 0.16 * rnd())];
      var base = { ovoid: 0.3, broad: 0.24, dome: 0.22, vase: 0.32, cone: 0.12, open: 0.36, small: 0.3 }[shape] * h, top = h, ch = top - base;
      var rad = function (t) {
        var e = Math.sqrt(Math.max(0, 1 - Math.pow(2 * t - 1, 2)));
        return r * (shape === 'vase' ? (0.35 + 0.75 * Math.sqrt(t)) * Math.min(1, (1 - t) * 4 + 0.2) : shape === 'cone' ? 1.15 * Math.pow(1 - t, 0.85) * Math.min(1, t * 6 + 0.3) : shape === 'dome' || shape === 'broad' ? Math.sqrt(Math.max(0, 1 - Math.pow(1.6 * t - 0.6, 2))) * 1.05 : e);
      };
      var bark = barkK === -2 ? [0.55, 0.52, 0.42, yr] : [0.20, 0.17, 0.14, yr], tr = 0.12 + h * 0.011;
      // trunk, and for the upright shapes a leader up into the crown
      var leader = shape === 'cone' || shape === 'ovoid' || shape === 'open';
      limb([x, g - 0.3, z], [x, g + base + 0.4, z], tr, tr * 0.8, 7, bark, barkK, 0, 0.05);
      if (leader) limb([x, g + base + 0.4, z], [x + (rnd() - 0.5) * 0.6, g + base + ch * 0.8, z + (rnd() - 0.5) * 0.6], tr * 0.75, tr * 0.18, 5, bark, barkK, 0.05, 0.6);
      // scaffold limbs fanning out of the trunk top
      var ns = shape === 'small' ? 4 : shape === 'cone' ? 6 : 5, rise = { ovoid: 0.9, broad: 0.55, dome: 0.65, vase: 1.25, cone: 0.25, open: 0.8, small: 0.6 }[shape], scaf = [];
      for (var k = 0; k < ns; k++) {
        var a = (k + rnd() * 0.6) / ns * 6.2832, t0 = shape === 'cone' ? 0.1 + k / ns * 0.6 : 0, y0 = g + base + 0.3 + t0 * ch, L1 = rad(Math.min(0.9, t0 + 0.35)) * 0.75;
        var mid = [x + Math.cos(a) * L1 * 0.5, y0 + L1 * rise * 0.6, z + Math.sin(a) * L1 * 0.5], end = [x + Math.cos(a + 0.25) * L1, y0 + L1 * rise, z + Math.sin(a + 0.25) * L1];
        var start = [x, y0, z]; limb(start, mid, tr * 0.55, tr * 0.38, 5, bark, barkK, 0.05, 0.3); limb(mid, end, tr * 0.38, tr * 0.16, 4, bark, barkK, 0.3, 0.6);
        scaf.push({ a: a, mid: mid, end: end });
      }
      // leaf clumps inside the crown's outline, each joined to the nearest limb by a twig
      var cc = [x, g + base + ch * 0.5, z], nCl = Math.round(Math.max(14, Math.min(130, r * ch * (shape === 'open' ? 0.95 : 1.4)))), S = Math.max(0.9, Math.min(2.0, 0.7 + r * 0.15)), per = shape === 'open' ? 6 : 8;
      for (var cI = 0; cI < nCl; cI++) {
        var t = Math.pow(rnd(), shape === 'cone' ? 1.3 : 0.85), an = rnd() * 6.2832, u = 1 - Math.pow(rnd(), 1.6) * (shape === 'open' ? 0.65 : 0.6);
        var R0 = rad(t) * u, cp = [x + Math.cos(an) * R0, g + base + 0.4 + t * (ch - 0.4), z + Math.sin(an) * R0];
        var best = scaf[0], bd = 1e9; scaf.forEach(function (s) { var d = Math.hypot(s.end[0] - cp[0], s.end[1] - cp[1], s.end[2] - cp[2]); if (d < bd) { bd = d; best = s; } });
        var fr = rnd(), from = [best.mid[0] + (best.end[0] - best.mid[0]) * fr, best.mid[1] + (best.end[1] - best.mid[1]) * fr, best.mid[2] + (best.end[2] - best.mid[2]) * fr];
        if (rnd() < 0.45 && !far) limb(from, [cp[0] * 0.8 + from[0] * 0.2, cp[1] * 0.8 + from[1] * 0.2, cp[2] * 0.8 + from[2] * 0.2], 0.035, 0.012, 3, bark, barkK, 0.6, 0.9);
        for (var q = 0; q < per; q++) {
          var c = [cp[0] + (rnd() - 0.5) * S * 1.1, cp[1] + (rnd() - 0.5) * S * 0.8, cp[2] + (rnd() - 0.5) * S * 1.1];
          // a card at a random tilt; lit with the crown's own outward normal so the clump shades as one soft mass
          var th = rnd() * 6.2832, ph = (rnd() - 0.5) * 1.6, nC = [Math.cos(th) * Math.cos(ph), Math.sin(ph), Math.sin(th) * Math.cos(ph)];
          var ax = Math.abs(nC[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], e1 = [nC[1] * ax[2] - nC[2] * ax[1], nC[2] * ax[0] - nC[0] * ax[2], nC[0] * ax[1] - nC[1] * ax[0]], l1 = Math.hypot(e1[0], e1[1], e1[2]); e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
          var e2 = [nC[1] * e1[2] - nC[2] * e1[1], nC[2] * e1[0] - nC[0] * e1[2], nC[0] * e1[1] - nC[1] * e1[0]], s2 = S * (0.8 + rnd() * 0.4) / 2 * (far ? 1.55 : 1);
          var dx = (c[0] - cc[0]) / r, dy = (c[1] - cc[1]) / (ch * 0.5 + 0.1), dz = (c[2] - cc[2]) / r, dl = Math.hypot(dx, dy, dz) || 1;
          var nO = [dx / dl, dy / dl + 0.25, dz / dl], ao = 0.45 + 0.55 * Math.min(1, dl), tone = 0.85 + rnd() * 0.3;
          var cl = [hue[0] * ao * tone, hue[1] * ao * tone, hue[2] * ao * tone, yr], sw = 0.6 + 0.4 * t;
          var corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (o) { return [[c[0] + (e1[0] * o[0] + e2[0] * o[1]) * s2, c[1] + (e1[1] * o[0] + e2[1] * o[1]) * s2, c[2] + (e1[2] * o[0] + e2[2] * o[1]) * s2], (o[0] + 1) / 2, (o[1] + 1) / 2]; });
          var rot = Math.floor(rnd() * 4); if (far && q >= 3) continue;
          [0, 1, 2, 0, 2, 3].forEach(function (j) { var C = corners[j], uv = [[C[1], C[2]], [1 - C[2], C[1]], [1 - C[1], 1 - C[2]], [C[2], 1 - C[1]]][rot]; push(C[0], nO, cl, [uv[0], uv[1], leaf, sw]); });
        }
      }
    });
    return self.tiled([{ data: new Float32Array(pos), size: 3 }, { data: new Float32Array(nor), size: 3 }, { data: new Float32Array(col), size: 4 }, { data: new Float32Array(ex), size: 4 }], null, 1.5);
    };
    // where the aerial photo shows a crown instead of the street under it
    this.crowns = (T.x || []).map(function (x0, i) { var h = Math.max(3, +T.h[i]); return [+x0, +T.z[i], Math.max(+T.r[i], h * 0.28)]; });
    this.treeMesh = build(); far = true; this.treeFar = build(); pos = nor = col = ex = null;
    this.leafAtlas();
  },
  // four leaf sprays painted once into a 2×2 atlas: simple, lobed, palmate and pinnate leaves
  leafAtlas: function () {
    var gl = this.gl, N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N * 2;
    var g = cv.getContext('2d'), R = 7, rnd = function () { R = (R * 16807) % 2147483647; return R / 2147483647; };
    var leafPath = function (kind, s) {
      g.beginPath();
      if (kind === 0) { g.moveTo(0, -s); g.bezierCurveTo(s * 0.75, -s * 0.55, s * 0.7, s * 0.6, 0, s * 0.45); g.bezierCurveTo(-s * 0.7, s * 0.6, -s * 0.75, -s * 0.55, 0, -s); }
      else if (kind === 1) { for (var i = 0; i <= 10; i++) { var a = i / 10 * 6.2832 - 1.5708, rr = (i % 2 ? 0.45 : 1) * s * (i === 5 || i === 4 || i === 6 ? 0.6 : 1); g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } }
      else if (kind === 2) { for (var j = 0; j < 7; j++) { var b = (j - 3) * 0.42 - 1.5708, L = s * (1 - Math.abs(j - 3) * 0.15); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(b - 0.2) * L * 0.6, Math.sin(b - 0.2) * L * 0.6, Math.cos(b) * L, Math.sin(b) * L); g.quadraticCurveTo(Math.cos(b + 0.2) * L * 0.6, Math.sin(b + 0.2) * L * 0.6, 0, 0); } }
      else { for (var k = 0; k < 6; k++) { var yy = -s + k * s * 0.36; [-1, 1].forEach(function (sd) { g.moveTo(0, yy); g.ellipse(sd * s * 0.2, yy, s * 0.17, s * 0.08, sd * 0.3, 0, 6.2832); }); } g.moveTo(0, s * 0.95); g.ellipse(0, -s * 1.05, s * 0.08, s * 0.16, 0, 0, 6.2832); }
      g.closePath();
    };
    for (var kind = 0; kind < 4; kind++) {
      var ox = (kind % 2) * N, oy = Math.floor(kind / 2) * N, n = [120, 80, 26, 30][kind], sz = [34, 44, 95, 80][kind];
      g.save(); g.beginPath(); g.rect(ox, oy, N, N); g.clip();
      for (var i = 0; i < n; i++) {
        var a = rnd() * 6.2832, d = Math.sqrt(rnd()) * (N * 0.5 - sz * 0.9), px = ox + N / 2 + Math.cos(a) * d, py = oy + N / 2 + Math.sin(a) * d, sh = Math.round(150 + rnd() * 105);
        g.save(); g.translate(px, py); g.rotate(rnd() * 6.2832); g.scale(1, 0.75 + rnd() * 0.5);
        leafPath(kind, sz * (0.75 + rnd() * 0.45)); g.fillStyle = 'rgb(' + sh + ',' + sh + ',' + sh + ')'; g.fill();
        g.strokeStyle = 'rgba(40,40,40,0.35)'; g.lineWidth = 1.5; g.stroke(); g.beginPath(); g.moveTo(0, -sz * 0.8); g.lineTo(0, sz * 0.5); g.strokeStyle = 'rgba(255,255,255,0.25)'; g.stroke();
        g.restore();
      }
      g.restore();
    }
    var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.leafTex = t;
  },
  // a photo shipped as base64 JPEG chunks → a mipmapped sRGB texture
  // the ground plan (a PNG, not colour): class in R (read texel by texel), curb distance in G (filtered)
  dataTex: function (P) {
    var gl = this.gl, tex = gl.createTexture();
    var order = (P.i || []).map(function (k, j) { return [+k, j]; }).sort(function (a, b) { return a[0] - b[0]; });
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 255, 0, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    var img = new Image();
    img.onload = function () {
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    };
    img.src = 'data:image/png;base64,' + order.map(function (o) { return String(P.b64[o[1]]); }).join('');
    return tex;
  },
  texture: function (P, done) {
    var gl = this.gl, tex = gl.createTexture();
    var order = (P.i || []).map(function (k, j) { return [+k, j]; }).sort(function (a, b) { return a[0] - b[0]; });
    var b64 = order.map(function (o) { return String(P.b64[o[1]]); }).join('');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([150, 150, 140, 255]));
    var img = new Image();
    img.onload = function () {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      var an = gl.getExtension('EXT_texture_filter_anisotropic');
      if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      done(img);
    };
    img.src = 'data:image/jpeg;base64,' + b64;
    return tex;
  },
  readMeshes: function (B, G) {
    var ctx = this.ctx, gl = this.gl, self = this;

    // ground grid
    var rows = []; (G.r || []).forEach(function (r, i) { rows[+r] = { h: String(G.h[i]).split(' ').map(Number), w: String(G.water[i]), x0: +G.x0[i], z: +G.z[i], dx: +G.dx[i] }; });
    var N = rows.length, gx0 = rows[0].x0, gz0 = rows[0].z, gd = rows[0].dx;
    this.grid = { n: N, x0: gx0, z0: gz0, dx: gd, h: rows.map(function (r) { return r.h; }), w: rows.map(function (r) { return r.w; }) };
    var gp = [], gi = [], wq = [];
    for (var r = 0; r < N; r++) for (var c = 0; c < N; c++) {
      var wet = rows[r].w.charAt(c) !== '0';
      gp.push(gx0 + c * gd, wet ? rows[r].h[c] - 2.2 : rows[r].h[c], gz0 + r * gd);
      if (wet) { var x = gx0 + c * gd, z = gz0 + r * gd, y = rows[r].h[c], e = gd / 2 + 0.05; wq.push(x - e, y, z - e, x + e, y, z - e, x + e, y, z + e, x - e, y, z - e, x + e, y, z + e, x - e, y, z + e); }
    }
    for (r = 0; r < N - 1; r++) for (c = 0; c < N - 1; c++) { var k = r * N + c; gi.push(k, k + N, k + N + 1, k, k + N + 1, k + 1); }
    var qp = [], qn = [], qm = [], H = function (rr, cc) { return gp[(rr * N + cc) * 3 + 1]; };
    for (r = 1; r < N - 1; r++) for (c = 1; c < N - 1; c++) {
      [[0, 1], [1, 0]].forEach(function (d) {
        var r2 = r + d[0], c2 = c + d[1], h1 = H(r, c), h2 = H(r2, c2), wet1 = rows[r].w.charAt(c) !== '0', wet2 = rows[r2].w.charAt(c2) !== '0';
        if (Math.abs(h1 - h2) < 1.1 && !(wet1 !== wet2)) return;
        var hi = Math.max(h1, h2), lo = Math.min(h1, h2) - 0.3, xm = gx0 + (c + c2) / 2 * gd, zm = gz0 + (r + r2) / 2 * gd;
        if (wet1 !== wet2) { var dry = wet1 ? h2 : h1; hi = Math.max(hi, dry); lo = rows[r].h[c] < 1 || rows[r2].h[c2] < 1 ? Math.min(rows[r].h[c], rows[r2].h[c2]) - 0.3 : lo; }
        var sgn = h1 > h2 ? 1 : -1, nx = d[1] * sgn, nz = d[0] * sgn, e = gd / 2 + 0.02;
        var a0 = d[1] ? [xm, zm - e] : [xm - e, zm], a1 = d[1] ? [xm, zm + e] : [xm + e, zm];
        qp.push(a0[0], lo, a0[1], a1[0], lo, a1[1], a1[0], hi, a1[1], a0[0], lo, a0[1], a1[0], hi, a1[1], a0[0], hi, a0[1]);
        for (var q = 0; q < 6; q++) qn.push(nx, 0, nz); qm.push(xm, zm, wet1 !== wet2 ? 1 : 0);
      });
    }
    // normals for the ground
    var gn = new Float32Array(gp.length);
    for (r = 0; r < N; r++) for (c = 0; c < N; c++) {
      var hh = function (rr, cc) { rr = Math.max(0, Math.min(N - 1, rr)); cc = Math.max(0, Math.min(N - 1, cc)); return gp[(rr * N + cc) * 3 + 1]; };
      var dxh = hh(r, c + 1) - hh(r, c - 1), dzh = hh(r + 1, c) - hh(r - 1, c), l = Math.hypot(dxh, 2 * gd * 2, dzh);
      k = (r * N + c) * 3; gn[k] = -dxh / l; gn[k + 1] = 4 * gd / l; gn[k + 2] = -dzh / l;
    }
    this.ground = this.tiled([{ data: new Float32Array(gp), size: 3 }, { data: gn, size: 3 }], new Uint32Array(gi), 0.5);
    this.water = this.vao([{ data: new Float32Array(wq), size: 3 }]); this.water.count = wq.length / 3;
    // the land beyond the model: a frame round the 700 m square, never over it (the old centre lies below its height in places)
    var R = 2000, oy = 3.6, E = HALF - 1, op = [], on = [];
    [[-R, -R, R, -E], [-R, E, R, R], [-R, -E, -E, E], [E, -E, R, E]].forEach(function (q) { [[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[1]], [q[2], q[3]], [q[0], q[3]]].forEach(function (v) { op.push(v[0], oy, v[1]); on.push(0, 1, 0); }); });
    this.outerMesh = this.vao([{ data: new Float32Array(op), size: 3 }, { data: new Float32Array(on), size: 3 }]);

    // buildings: flat-shaded triangles; per vertex position, normal, (year, floors, eave, ground), (top, seed, roof?, index)
    var pos = [], nor = [], a1 = [], a2 = [];
    this.buildings = []; var occ = new Uint8Array(SIZE * SIZE); this.roofH = new Float32Array(SIZE * SIZE); this.yrCell = new Uint16Array(SIZE * SIZE); this.cellB = new Int32Array(SIZE * SIZE).fill(-1);
    (B.id || []).forEach(function (id, bi) {
      var V = String(B.v[bi]).split(' ').map(function (q) { var k = q.split(','); return [k[0] / 20, k[1] / 20, k[2] / 20]; });
      var o = { id: String(id), year: +B.year[bi] || 0, floors: +B.floors[bi] || 0, ground: +B.ground[bi], eave: +B.eave[bi], top: +B.top[bi], cx: +B.cx[bi], cz: +B.cz[bi], name: B.name ? String(B.name[bi] || '') : '' };
      // the assessor's wall type: 0 unknown, 1 brick, 2 clapboard, 3 stucco, 4 stone, 5 concrete, 6 glass, 7 a free-standing wall
      o.mat = ({ brick: 1, wood: 2, stucco: 3, stone: 4, concrete: 5, glass: 6, wall: 7 })[B.mat ? String(B.mat[bi]) : ''] || 0;
      // stone: the Dom tower, the churches (old and tall, or medieval with no storeys registered), and the Dom tower's registered upper part
      o.stone = false;
      self.buildings.push(o);
      var seed = ((bi * 2654435761) % 1000) / 1000;
      // Memorial Church (1932): the tower is brick to its clock stage; the belfry stages and spire over it are white-painted wood
      var spire = /^Memorial Church/.test(o.name) ? 37.5 : 1e9;
      var add = function (tris, roof) {
        if (!tris) return;
        String(tris).split(' ').forEach(function (t) {
          var k = t.split(','), A = V[+k[0]], Bv = V[+k[1]], C = V[+k[2]];
          if (!A || !Bv || !C) return;
          var white = Math.max(A[1], Bv[1], C[1]) > spire && Math.min(A[1], Bv[1], C[1]) > spire - 1.5;
          var ux = Bv[0] - A[0], uy = Bv[1] - A[1], uz = Bv[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
          // CityJSON rings are counter-clockwise seen from outside; our z is flipped (south), so the cross flips
          var nx = -(uy * vz - uz * vy), ny = -(uz * vx - ux * vz), nz = -(ux * vy - uy * vx), l = Math.hypot(nx, ny, nz) || 1;
          [A, Bv, C].forEach(function (p) {
            pos.push(p[0], p[1], p[2]); nor.push(nx / l, ny / l, nz / l);
            a1.push(o.year, o.stone ? -1 : Math.min(o.floors, 60) + (white ? 8 : o.mat) / 16, o.eave, o.ground); a2.push(o.top, seed, roof && !white ? 1 : 0, bi);
          });
          if (roof) self.rasterize(occ, A, Bv, C, o.year > 0 ? o.year : 1, bi);
        });
      };
      add(B.r[bi], true); add(B.w[bi], false);
    });
    this.occ = occ;
    // a dry step in the ground under a building's footprint is the height data under its floor, not a wall: drop it (it floated once the year slider took the building away)
    var fp = [], fn = [];
    for (var s = 0; s < qm.length / 3; s++) {
      var mx = Math.floor(qm[s * 3] + HALF), mz = Math.floor(qm[s * 3 + 1] + HALF);
      var under = false; if (!qm[s * 3 + 2]) for (var oz = -2; oz <= 2; oz++) for (var ox = -2; ox <= 2; ox++) { var ux = mx + ox, uz = mz + oz; if (ux >= 0 && uz >= 0 && ux < SIZE && uz < SIZE && occ[uz * SIZE + ux]) under = true; }
      if (under) continue;
      for (var v = s * 18; v < s * 18 + 18; v++) { fp.push(qp[v]); fn.push(qn[v]); }
    }
    this.quay = this.vao([{ data: new Float32Array(fp), size: 3 }, { data: new Float32Array(fn), size: 3 }]);
    this.bmesh = this.tiled([{ data: new Float32Array(pos), size: 3 }, { data: new Float32Array(nor), size: 3 }, { data: new Float32Array(a1), size: 4 }, { data: new Float32Array(a2), size: 4 }], null, 0.2);
    this.bmesh.count = pos.length / 3;
    var tall = this.buildings.slice().sort(function (a, b) { return b.top - a.top; })[0];
    var old = this.buildings.filter(function (b) { return b.year > 1005; }).sort(function (a, b) { return a.year - b.year; })[0];
    this.dom = tall;
    this.summary = { years: this.buildings.map(function (b) { return b.year; }), buildings: this.buildings.length, tallest: { id: tall.id, year: tall.year, top: tall.top, cx: tall.cx, cz: tall.cz }, oldest: old ? { id: old.id, year: old.year } : null };
  },
  rasterize: function (occ, A, B, C, yr, bi) {
    var x0 = Math.floor(Math.min(A[0], B[0], C[0]) + HALF), x1 = Math.ceil(Math.max(A[0], B[0], C[0]) + HALF), z0 = Math.floor(Math.min(A[2], B[2], C[2]) + HALF), z1 = Math.ceil(Math.max(A[2], B[2], C[2]) + HALF);
    var d = (B[2] - C[2]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[2] - C[2]); if (Math.abs(d) < 1e-9) return;
    for (var z = Math.max(0, z0); z <= Math.min(SIZE - 1, z1); z++) for (var x = Math.max(0, x0); x <= Math.min(SIZE - 1, x1); x++) {
      var px = x - HALF + 0.5, pz = z - HALF + 0.5;
      var l1 = ((B[2] - C[2]) * (px - C[0]) + (C[0] - B[0]) * (pz - C[2])) / d, l2 = ((C[2] - A[2]) * (px - C[0]) + (A[0] - C[0]) * (pz - C[2])) / d;
      if (l1 >= -0.05 && l2 >= -0.05 && l1 + l2 <= 1.05) { occ[z * SIZE + x] = 1; if (bi != null) this.cellB[z * SIZE + x] = bi; if (yr) { var YC = this.yrCell, q = YC[z * SIZE + x]; if (!q || yr < q) YC[z * SIZE + x] = yr; } var hy = l1 * A[1] + l2 * B[1] + (1 - l1 - l2) * C[1], RH = this.roofH; if (hy > RH[z * SIZE + x]) RH[z * SIZE + x] = hy; }
    }
  },
  groundAt: function (x, z) {
    var g = this.grid, c = (x - g.x0) / g.dx, r = (z - g.z0) / g.dx, c0 = Math.max(0, Math.min(g.n - 2, Math.floor(c))), r0 = Math.max(0, Math.min(g.n - 2, Math.floor(r))), fc = Math.min(1, Math.max(0, c - c0)), fr = Math.min(1, Math.max(0, r - r0));
    var H = g.h; return (H[r0][c0] * (1 - fc) + H[r0][c0 + 1] * fc) * (1 - fr) + (H[r0 + 1][c0] * (1 - fc) + H[r0 + 1][c0 + 1] * fc) * fr;
  },
  blocked: function (x, z, feet) {
    if (Math.abs(x) > HALF - 3 || Math.abs(z) > HALF - 3) return true;
    var g = this.grid, c = Math.round((x - g.x0) / g.dx), r = Math.round((z - g.z0) / g.dx), low = feet == null || feet < this.walkGround(x, z) + 0.6;
    if (low && g.w[r] && g.w[r].charAt(c) === '1' && !(this.deck && this.deck[r * g.n + c])) return true;
    var o = this.occ, RH = this.roofH, R = 0.7;
    for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) { var k = Math.floor(z + b * R + HALF) * SIZE + Math.floor(x + a * R + HALF); if (o[k] === 1 && (feet == null || !RH[k] || RH[k] > feet + 0.6)) return true; }
    return false;
  },

  // sort a mesh's triangles into 50 m squares; each square keeps its range and its box
  tiled: function (attrs, index, pad) {
    var T = 50, NT = Math.ceil(SIZE / T), p = attrs[0].data, nTri = index ? index.length / 3 : p.length / 9, NN = NT * NT;
    var tileOf = new Int32Array(nTri), cnt = new Int32Array(NN), vi = function (t, k) { return index ? index[t * 3 + k] : t * 3 + k; };
    for (var t = 0; t < nTri; t++) {
      var a = vi(t, 0), b = vi(t, 1), c = vi(t, 2), cx = (p[a * 3] + p[b * 3] + p[c * 3]) / 3, cz = (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3;
      var tx = Math.max(0, Math.min(NT - 1, Math.floor((cx + HALF) / T))), tz = Math.max(0, Math.min(NT - 1, Math.floor((cz + HALF) / T)));
      tileOf[t] = tz * NT + tx; cnt[tz * NT + tx]++;
    }
    var start = new Int32Array(NN), at = new Int32Array(NN), box = new Float32Array(NN * 6);
    for (var i = 1; i < NN; i++) start[i] = start[i - 1] + cnt[i - 1];
    for (i = 0; i < NN; i++) { at[i] = start[i]; box.set([1e9, 1e9, 1e9, -1e9, -1e9, -1e9], i * 6); }
    var out = index ? null : attrs.map(function (q) { return { data: new Float32Array(q.data.length), size: q.size }; }), oi = index ? new Uint32Array(index.length) : null;
    for (t = 0; t < nTri; t++) {
      var id = tileOf[t], slot = at[id]++;
      for (var k = 0; k < 3; k++) {
        var v = vi(t, k), B = id * 6;
        for (var d = 0; d < 3; d++) { var q = p[v * 3 + d]; if (q < box[B + d]) box[B + d] = q; if (q > box[B + 3 + d]) box[B + 3 + d] = q; }
        if (oi) oi[slot * 3 + k] = v;
        else attrs.forEach(function (A, ai) { var sz = A.size; for (var e = 0; e < sz; e++) out[ai].data[(slot * 3 + k) * sz + e] = A.data[v * sz + e]; });
      }
    }
    var tiles = [];
    for (i = 0; i < NN; i++) if (cnt[i]) { var b6 = Array.prototype.slice.call(box, i * 6, i * 6 + 6); b6[0] -= pad; b6[1] -= pad; b6[2] -= pad; b6[3] += pad; b6[4] += pad; b6[5] += pad; tiles.push({ first: start[i] * 3, count: cnt[i] * 3, box: b6, cx: (b6[0] + b6[3]) / 2, cy: (b6[1] + b6[4]) / 2, cz: (b6[2] + b6[5]) / 2 }); }
    var o = this.vao(out || attrs, oi); o.tiles = tiles; if (!oi) o.count = p.length / 3; return o;
  },
  // the squares of a mesh in the view, nearest first; whole draws (shadows) still use count
  drawTiles: function (m, F, dmin, dmax) {
    var gl = this.gl, e = F.eye, vis = [];
    m.tiles.forEach(function (t) {
      var b = t.box, pl = F.planes;
      if (dmin != null) { var nx = Math.max(b[0] - e[0], 0, e[0] - b[3]), nz = Math.max(b[2] - e[2], 0, e[2] - b[5]), nd = Math.hypot(nx, nz); if (nd < dmin || nd >= dmax) return; }
      for (var i = 0; i < 6; i++) { var P = pl[i]; if (P[0] * (P[0] > 0 ? b[3] : b[0]) + P[1] * (P[1] > 0 ? b[4] : b[1]) + P[2] * (P[2] > 0 ? b[5] : b[2]) + P[3] < 0) return; }
      vis.push([(t.cx - e[0]) * (t.cx - e[0]) + (t.cz - e[2]) * (t.cz - e[2]), t]);
    });
    vis.sort(function (a, b) { return a[0] - b[0]; });
    gl.bindVertexArray(m.vao); this.drawn = (this.drawn || 0) + vis.length;
    vis.forEach(function (v) { var t = v[1]; if (m.index) gl.drawElements(gl.TRIANGLES, t.count, gl.UNSIGNED_INT, t.first * 4); else gl.drawArrays(gl.TRIANGLES, t.first, t.count); });
  },
  frustum: function (m, eye) {
    var r = function (i) { return [m[i], m[4 + i], m[8 + i], m[12 + i]]; }, a = r(0), b = r(1), c = r(2), w = r(3), pl = [];
    [[1, a], [-1, a], [1, b], [-1, b], [1, c], [-1, c]].forEach(function (q) { pl.push([w[0] + q[0] * q[1][0], w[1] + q[0] * q[1][1], w[2] + q[0] * q[1][2], w[3] + q[0] * q[1][3]]); });
    return { planes: pl, eye: eye };
  },
  vao: function (attrs, index) {
    var gl = this.gl, v = gl.createVertexArray(); gl.bindVertexArray(v);
    attrs.forEach(function (a, i) {
      var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a.data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, a.size, gl.FLOAT, false, 0, 0);
    });
    var o = { vao: v, count: attrs[0].data.length / attrs[0].size };
    if (index) { var ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); o.index = index.length; }
    gl.bindVertexArray(null);
    return o;
  },

  // ---- shaders -----------------------------------------------------------------------
  programs: function () {
    var ctx = this.ctx, gl = this.gl;
    var LIGHT = [
      'uniform vec3 u_sun; uniform vec3 u_eye; uniform mat4 u_svp; uniform highp sampler2DShadow u_shadow; uniform vec3 u_sky; uniform vec3 u_haze; uniform float u_sunUp; uniform float u_day; uniform vec4 u_lamps[12]; uniform int u_nl;',
      'uniform highp sampler2DArray u_mc; uniform highp sampler2DArray u_mn; uniform sampler2D u_ao; uniform float u_mat; uniform float u_aces;',
      'vec3 matC(vec2 uv, float L) { return texture(u_mc, vec3(uv, L)).rgb; }',
      'vec3 matAvg(float L) { return textureLod(u_mc, vec3(0.5, 0.5, L), 9.0).rgb + 1e-3; }',
      'vec3 matN(vec2 uv, float L, vec3 n, vec3 t, vec3 b) { vec3 m = texture(u_mn, vec3(uv, L)).xyz * 2.0 - 1.0; return normalize(t * m.x + b * m.y + n * m.z); }',
      'float shadowAt(vec3 p, vec3 n) {',
      '  vec4 q = u_svp * vec4(p + n * 0.25, 1.0); vec3 s = q.xyz / q.w * 0.5 + 0.5;',
      '  if (s.x < 0.0 || s.x > 1.0 || s.y < 0.0 || s.y > 1.0) return 1.0;',
      // the hardware filters each lookup over 2×2 texels: four lookups half a texel apart near the eye, one far away
      '  float z = s.z - 0.0012; if (length(p - u_eye) > 140.0) return texture(u_shadow, vec3(s.xy, z));',
      '  vec2 t = vec2(0.5 / 4096.0);',
      '  return 0.25 * (texture(u_shadow, vec3(s.xy + vec2(-t.x, -t.y), z)) + texture(u_shadow, vec3(s.xy + vec2(t.x, -t.y), z)) + texture(u_shadow, vec3(s.xy + vec2(-t.x, t.y), z)) + texture(u_shadow, vec3(s.xy + t, z)));',
      '}',
      // street lamps after dark: a warm pool round each of the nearest few
      'vec3 lampLight(vec3 p, vec3 n) {',
      '  vec3 s = vec3(0.0); if (u_day > 0.97) return s;',
      '  for (int i = 0; i < 12; i++) { if (i >= u_nl) break; vec3 L = u_lamps[i].xyz - p; float d2 = dot(L, L); if (d2 > 256.0) continue; float d = sqrt(d2);',
      '    float a = (1.0 - smoothstep(4.0, 16.0, d)) / (1.0 + d * d * 0.06); s += a * (0.35 + 0.65 * max(dot(n, L / max(d, 0.01)), 0.0)); }',
      '  return vec3(1.0, 0.66, 0.34) * 2.6 * s * (1.0 - u_day);',
      '}',
      'vec3 light(vec3 albedo, vec3 n, vec3 p, float ao) {',
      '  float d = max(dot(n, u_sun), 0.0) * u_sunUp; float sh = d > 0.0 ? shadowAt(p, n) : 0.0;',
      '  vec3 amb = (mix(vec3(0.42, 0.40, 0.38), u_sky * 0.95, 0.5 + 0.5 * n.y) + vec3(0.62, 0.48, 0.36) * 0.42 * (1.0 - max(n.y, 0.0)) * u_sunUp) * ao;',
      '  return albedo * (amb * 0.52 * (0.12 + 0.88 * u_day) + vec3(1.0, 0.92, 0.80) * 2.35 * d * sh + lampLight(p, n));',
      '}',
      'vec3 finish(vec3 c, vec3 p) {',
      '  float dist = length(p - u_eye); float f = 1.0 - exp(-dist * 0.00028);',
      '  c = mix(c, u_haze, clamp(f, 0.0, 0.55));',
      '  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(lum), c, 1.18), 0.0);',
      '  if (u_aces > 0.5) { c *= 1.1; c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); } else c = c / (1.0 + c * 0.12);',
      '  return pow(c, vec3(1.0 / 2.2));',
      '}',
    ].join('\n');
    var VS_B = [
      '#version 300 es',
      'layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nor; layout(location=2) in vec4 a_b1; layout(location=3) in vec4 a_b2;',
      'uniform mat4 u_vp; uniform float u_year; uniform float u_ghost; out vec3 v_pos; out vec3 v_nor; out vec4 v_b1; out vec4 v_b2;',
      // a building not in this pass (later than the year, or not a ghost) leaves the screen whole: no pixel of it is shaded
      'void main() { v_pos = a_pos; v_nor = a_nor; v_b1 = a_b1; v_b2 = a_b2; bool later = a_b1.x > u_year && a_b1.x > 0.0;',
      '  gl_Position = (u_ghost < 0.5) == later ? vec4(2.0, 2.0, 2.0, 1.0) : u_vp * vec4(a_pos, 1.0); }',
    ].join('\n');
    var FS_B = [
      '#version 300 es', 'precision highp float;',
      'in vec3 v_pos; in vec3 v_nor; in vec4 v_b1; in vec4 v_b2;',
      'uniform sampler2D u_photo; uniform float u_year; uniform float u_ghost; uniform float u_tint; uniform float u_pick; uniform highp sampler2D u_roof;',
      LIGHT,
      'out vec4 o;',
      'float h1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }',
      'float vn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = h1(i.x + i.y * 57.0), b = h1(i.x + 1.0 + i.y * 57.0), c = h1(i.x + (i.y + 1.0) * 57.0), d = h1(i.x + 1.0 + (i.y + 1.0) * 57.0); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
      'vec3 century(float y) {',
      '  if (y < 1500.0) return vec3(0.55, 0.20, 0.16); if (y < 1700.0) return vec3(0.78, 0.45, 0.18); if (y < 1850.0) return vec3(0.85, 0.72, 0.35);',
      '  if (y < 1945.0) return vec3(0.48, 0.62, 0.55); return vec3(0.42, 0.52, 0.72);',
      '}',
      'void main() {',
      '  float year = v_b1.x, floors = v_b1.y, eave = v_b1.z, ground = v_b1.w, top = v_b2.x, seed = v_b2.y, roof = v_b2.z;',
      '  float mid = floors < 0.0 ? 0.0 : floor(fract(floors) * 16.0 + 0.5); floors = floors < 0.0 ? floors : floor(floors);',
      '  bool later = year > u_year && year > 0.0;',
      '  vec3 n = normalize(v_nor); if (dot(n, u_eye - v_pos) < 0.0) n = -n;',
      '  if (u_ghost > 0.5) { float e = pow(1.0 - abs(dot(n, normalize(u_eye - v_pos))), 2.0); o = vec4(vec3(0.95, 0.97, 1.0), 0.06 + 0.22 * e); return; }',
      '  vec3 col;',
      // roofs and walls each set what to light; one light() call below lights both (two inlined copies cost every building pixel registers)
      '  vec3 lA = vec3(0.0), lN = vec3(0.0, 1.0, 0.0), lAdd = vec3(0.0), phc = vec3(0.0); float lO = 1.0, fw = 0.0; bool doL = false;',
      // tops within 2.5 m of the ground (steps, garden walls, low terraces) are granite, not roofing
      '  float lowTop = roof > 0.5 ? 1.0 - smoothstep(2.0, 2.6, v_pos.y - ground) : 0.0;',
      '  if (lowTop > 0.5) {',
      '    vec2 guv = v_pos.xz / 1.2; vec3 ma = matAvg(5.0); vec3 alb = mix(ma, matC(guv, 5.0), u_mat) / max(dot(ma, vec3(0.2126, 0.7152, 0.0722)), 0.005) * 0.2 * vec3(0.98, 0.97, 0.95);',
      '    lA = vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.0, 0.98, 0.95); lN = n; lO = 0.85; doL = true;',
      '  } else if (roof > 0.5) {',
      '    vec2 uv = vec2(v_pos.x / 700.0 + 0.5, v_pos.z / 700.0 + 0.5);',
      '    vec3 ph = texture(u_photo, uv).rgb; float dist = length(v_pos - u_eye);',
      '    if (n.y < 0.96) {',
      // a pitched roof is clay pantile or dark tile, laid along the slope and lit by this sun; the photo, lit by another, only nudges its tone
      '      vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), n)); vec3 Bt = normalize(cross(n, T)); vec2 ruv = vec2(dot(v_pos, T), dot(v_pos, Bt)) / 2.0 + vec2(seed * 0.71, 0.0);',
      '      vec4 rl = texelFetch(u_roof, ivec2(int(v_b2.w + 0.5), 0), 0); float RL = rl.r > 0.5 ? 6.0 : 7.0; float k2 = h1(seed * 17.0 + 5.0);',
      // brightness from the photo averaged over this roof (all its slopes, so the old sun cancels), clamped to what clay and slate can be
      '      vec3 ma = matAvg(RL); float target = clamp(rl.g * 0.4 * (RL < 6.5 ? 0.8 : 0.65), RL < 6.5 ? 0.08 : 0.05, RL < 6.5 ? 0.17 : 0.11) * (0.88 + 0.24 * k2);',
      '      vec3 alb = mix(ma, matC(ruv, RL), u_mat) / max(dot(ma, vec3(0.2126, 0.7152, 0.0722)), 0.005) * target;',
      // clay weathers brown; slate is near neutral, a little cool
      '      alb = RL < 6.5 ? mix(vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), alb, mix(0.55, 0.8, k2)) * vec3(1.0, 0.93, 0.9) : vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.0, 0.99, 0.985);',
      '      float tone = clamp(dot(ph, vec3(0.2126, 0.7152, 0.0722)) / max(rl.g * 0.4, 0.01), 0.75, 1.3); alb *= mix(1.0, tone, 0.2);',
      '      vec3 rn = normalize(mix(n, matN(ruv, RL, n, T, Bt), u_mat));',
      '      lA = alb; lN = rn; lO = 0.9; doL = true;',
      // from high up the photo's own roofscape reads truer: some of it comes back with distance
      '      fw = smoothstep(250.0, 650.0, dist) * 0.6; phc = ph * (0.62 + 0.5 * max(dot(n, u_sun), 0.0) * u_sunUp) * 1.15;',
      '    } else {',
      // a flat roof: bitumen or gravel in the roof's own mean colour, the photo's fine detail (skylights, plant boxes) kept as a damped ratio so its smeared shadows flatten, lit by this sun
      '      vec3 mc = texelFetch(u_roof, ivec2(int(v_b2.w + 0.5), 1), 0).rgb; mc *= mc; float ml = dot(mc, vec3(0.2126, 0.7152, 0.0722));',
      '      vec3 base = mix(vec3(ml), mc, 0.45) * vec3(1.02, 1.0, 0.96) * clamp(0.85 * ml, 0.05, 0.2) / max(ml, 0.01);',
      '      float det = clamp(dot(ph, vec3(0.2126, 0.7152, 0.0722)) / max(ml, 0.01), 0.75, 1.3);',
      '      vec2 gq = v_pos.xz * 9.0; float gr = fract(sin(dot(floor(gq), vec2(12.99, 78.23))) * 43758.5); float gfade = 1.0 - smoothstep(8.0, 40.0, dist);',
      '      vec3 hue = ph / max(dot(ph, vec3(0.2126, 0.7152, 0.0722)), 0.01) * dot(base, vec3(0.2126, 0.7152, 0.0722));',
      '      lA = mix(base, hue, 0.3) * det * (1.0 + (gr - 0.5) * 0.25 * gfade); lN = n; lO = 0.85; doL = true;',
      '      fw = smoothstep(250.0, 650.0, dist) * 0.6; phc = ph * (0.62 + 0.5 * max(dot(n, u_sun), 0.0) * u_sunUp) * 1.15;',
      '    }',
      '  } else {',
      // walls: a brick or plaster per building, windows storey by storey below the eaves
      '    float k = h1(seed * 13.0 + 1.0);',
      '    vec3 brick = year < 1950.0 ? (k < 0.40 ? vec3(0.40, 0.16, 0.10) : k < 0.66 ? vec3(0.48, 0.24, 0.15) : k < 0.84 ? vec3(0.31, 0.17, 0.12) : k < 0.93 ? vec3(0.74, 0.70, 0.62) : vec3(0.58, 0.52, 0.42))',
      '                               : (k < 0.4 ? vec3(0.55, 0.52, 0.48) : k < 0.7 ? vec3(0.40, 0.25, 0.18) : vec3(0.72, 0.70, 0.66));',
      '    brick *= 0.9 + 0.2 * h1(seed * 7.0 + 3.0);',
      // the Dom and the old churches: limestone and tuff, no house windows
      '    bool stone = floors < 0.0;',
      '    if (stone) brick = vec3(0.66, 0.62, 0.52) * (0.92 + 0.12 * h1(floor(v_pos.y / 0.4) + seed));',
      '    brick = pow(brick, vec3(2.2));',
      '    if (mid > 0.5 && mid < 1.5) brick = pow(k < 0.45 ? vec3(0.40, 0.16, 0.10) : k < 0.75 ? vec3(0.48, 0.24, 0.15) : vec3(0.31, 0.17, 0.12), vec3(2.2)) * (0.9 + 0.2 * h1(seed * 7.0 + 3.0));',
      '    vec3 paint = k < 0.30 ? vec3(0.86, 0.85, 0.80) : k < 0.48 ? vec3(0.62, 0.64, 0.62) : k < 0.62 ? vec3(0.86, 0.76, 0.52) : k < 0.74 ? vec3(0.42, 0.50, 0.58) : k < 0.84 ? vec3(0.50, 0.20, 0.16) : k < 0.92 ? vec3(0.34, 0.42, 0.34) : vec3(0.78, 0.66, 0.56);',
      '    if (mid > 1.5 && mid < 2.5) brick = pow(paint, vec3(2.2));',
      '    if (mid > 2.5 && mid < 3.5) brick = pow(vec3(0.80, 0.76, 0.68), vec3(2.2));',
      '    if (mid > 3.5 && mid < 4.5) brick = pow(vec3(0.70, 0.67, 0.60), vec3(2.2));',
      '    if (mid > 4.5 && mid < 6.5) brick = pow(vec3(0.62, 0.61, 0.58), vec3(2.2));',
      '    if (mid > 7.5) brick = pow(vec3(0.90, 0.89, 0.85), vec3(2.2));',
      '    float ML = mid > 0.5 && mid < 1.5 ? (k < 0.45 ? 0.0 : k < 0.75 ? 1.0 : 2.0) : mid > 1.5 && mid < 2.5 ? 3.0 : mid > 2.5 && mid < 3.5 ? 4.0 : mid > 3.5 && mid < 4.5 ? 5.0 : mid > 4.5 && mid < 6.5 ? 10.0 : mid > 7.5 ? 3.0 : mid > 6.5 ? 5.0 : stone ? 5.0 : year < 1950.0 ? (k < 0.34 ? 0.0 : k < 0.62 ? 1.0 : k < 0.82 ? 2.0 : k < 0.91 ? 3.0 : 4.0) : (k < 0.4 ? 4.0 : k < 0.75 ? 1.0 : 2.0);',
      '    vec2 t = normalize(vec2(-n.z, n.x) + 1e-5); float u = dot(v_pos.xz, t); float y = v_pos.y - ground;',
      '    vec2 muv = vec2(-u, v_pos.y) / (stone ? 2.2 : 1.15) + vec2(seed * 0.37, 0.0); vec3 mt = matC(muv, ML) * (0.88 + 0.24 * h1(seed * 5.0 + 2.0)) * (ML > 2.5 && ML < 4.5 ? vec3(0.86, 0.80, 0.70) : ML > 4.5 ? vec3(0.82, 0.84, 0.86) : vec3(1.0));',
      '    if (mid > 1.5) mt = brick * clamp(matC(muv, ML) / matAvg(ML), 0.45, 1.7);',
      '    else if (mid > 0.5) { vec3 LW = vec3(0.2126, 0.7152, 0.0722); vec3 hue = mix(vec3(1.0), brick / max(dot(brick, LW), 1e-4), 0.72); mt = mix(mt, hue * dot(mt, LW), 0.6); }',
      '    vec3 nm = matN(muv, ML, n, -vec3(t.x, 0.0, t.y), vec3(0.0, 1.0, 0.0));',
      '    brick = mix(brick, mt, u_mat);',
      '    float storeys = max(1.0, floors); float sh = clamp((eave - ground) / storeys, 2.7, 4.2); float fl = floor(y / sh); float fy = fract(y / sh);',
      '    float gap = year < 1900.0 ? 1.45 + 0.35 * h1(seed * 3.1) : 1.9 + 0.8 * h1(seed * 3.1);',
      '    float fu = fract(u / gap);',
      '    float wu = fwidth(u / gap), wy = fwidth(y / sh); float fade = clamp(1.0 - max(wu, wy) * 2.5, 0.0, 1.0);',
      '    float wide = fl < 0.5 ? 0.42 : 0.30; float lo = fl < 0.5 ? 0.12 : 0.28, hi = fl < 0.5 ? 0.86 : 0.82;',
      '    float inX = smoothstep(0.5 - wide - wu, 0.5 - wide + wu, fu) * (1.0 - smoothstep(0.5 + wide - wu, 0.5 + wide + wu, fu));',
      '    float inY = smoothstep(lo - wy, lo + wy, fy) * (1.0 - smoothstep(hi - wy, hi + wy, fy));',
      '    float win = inX * inY * step(0.5, abs(n.y) < 0.6 ? 1.0 : 0.0) * step(y, eave - ground - 0.4) * step(0.3, y) * (stone || mid > 6.5 ? 0.0 : 1.0);',
      '    float frame = inX * inY - smoothstep(0.5 - wide + 0.05, 0.5 - wide + 0.06, fu) * (1.0 - smoothstep(0.5 + wide - 0.06, 0.5 + wide - 0.05, fu)) * smoothstep(lo + 0.04, lo + 0.05, fy) * (1.0 - smoothstep(hi - 0.05, hi - 0.04, fy));',
      '    vec3 v = normalize(u_eye - v_pos); float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);',
      '    vec3 rv = reflect(-v, n); float wid = h1(floor(u / gap) * 7.3 + fl * 3.1 + seed * 11.0);',
      '    float frf = 0.06 + 0.94 * pow(1.0 - max(dot(n, v), 0.0), 5.0); frf = max(frf, 0.1);',
      'vec3 opp = pow(mix(vec3(0.42, 0.24, 0.17), vec3(0.62, 0.58, 0.52), h1(wid * 5.3)), vec3(2.2)) * (0.5 + 0.5 * step(0.35, fract(rv.y * 9.0 + wid))) * 0.5;',
      'float hz = smoothstep(0.22, 0.55, rv.y + (h1(wid * 3.9) - 0.5) * 0.12);',
      'vec3 env = mix(mix(vec3(0.05, 0.048, 0.045), opp, smoothstep(-0.25, 0.0, rv.y)), mix(u_haze * 1.05, u_sky * 0.9, clamp(rv.y * 1.5, 0.0, 1.0)), hz) * (0.2 + 0.8 * u_day);',
      'env += vec3(1.0, 0.9, 0.75) * 6.0 * pow(max(dot(rv, u_sun), 0.0), 350.0) * u_sunUp;',
      'vec3 glass = vec3(0.015, 0.017, 0.018);',
      '    vec3 avg = mix(brick, glass, 0.22);',
      // only window pixels pay for the trace into the room: most of a wall is wall
      '    vec3 wall = brick; float inGlass = 0.0, fb = 0.0; vec3 roomRad = vec3(0.0);',
      '    if (win > 0.001) {',
      // the window is set into the wall: trace the view to the glass, then on into a room
      '    vec3 X3 = vec3(t.x, 0.0, t.y); vec3 rd = -v; vec3 rl = vec3(dot(rd, X3), rd.y, max(dot(rd, -n), 0.03));',
      '    float W = wide * gap, H = (hi - lo) * sh; vec2 wp = vec2((fu - 0.5) * gap, (fy - lo) * sh);',
      '    float dR = year < 1900.0 ? 0.2 : 0.11; vec2 hg = wp + rl.xy * (dR / rl.z);',
      '    inGlass = step(abs(hg.x), W) * step(0.0, hg.y) * step(hg.y, H);',
      '    float RW = gap * 0.5 + 0.7, RD = 3.0 + 2.5 * h1(wid * 5.1), f0 = -lo * sh, ce = (1.0 - lo) * sh;',
      '    float sx = rl.x >= 0.0 ? 1.0 : -1.0; float tx = (sx * RW - hg.x) / (abs(rl.x) < 1e-4 ? sx * 1e-4 : rl.x);',
      '    float ty = rl.y > 0.0 ? (ce - hg.y) / rl.y : (f0 - hg.y) / min(rl.y, -1e-4); float tz = RD / rl.z; float tm = min(tx, min(ty, tz));',
      '    vec3 hp = vec3(hg, 0.0) + rl * tm;',
      '    vec3 paper = pow(mix(vec3(0.80, 0.74, 0.62), mix(vec3(0.52, 0.60, 0.56), vec3(0.70, 0.52, 0.45), h1(wid * 8.7)), h1(wid * 3.3)), vec3(2.2));',
      '    vec3 room = tm == tz ? paper : tm == ty ? (rl.y > 0.0 ? vec3(0.62) : pow(vec3(0.36, 0.22, 0.12), vec3(2.2)) * (0.8 + 0.2 * step(0.5, fract(hp.x * 2.0)))) : paper * 0.75;',
      // a picture or a shelf on the back wall, a dark sofa or cabinet against it
      '    if (tm == tz) { vec2 pc = hp.xy - vec2((h1(wid * 2.2) - 0.5) * gap, f0 + 1.6); room = mix(room, pow(vec3(0.2, 0.25, 0.3) + 0.4 * h1(wid * 6.6), vec3(2.2)), step(abs(pc.x), 0.4) * step(abs(pc.y), 0.3) * step(0.4, h1(wid * 7.7)));',
      '      room = mix(room, pow(vec3(0.16, 0.11, 0.08), vec3(2.2)), step(hp.y, f0 + 0.85) * step(abs(hp.x - (h1(wid * 1.9) - 0.5) * gap * 0.6), 0.9) * step(0.3, h1(wid * 4.4))); }',
      '    float deep = exp(-hp.z * 0.3);',
      '    float cur = step(0.35, h1(wid * 4.2)) * step(W * (0.5 + 0.35 * h1(wid * 9.1)), abs(hg.x));',
      '    vec3 cloth = pow(mix(vec3(0.85, 0.82, 0.74), mix(vec3(0.45, 0.12, 0.10), vec3(0.20, 0.28, 0.40), h1(wid * 2.9)), step(0.6, h1(wid * 3.7))), vec3(2.2));',
      '    float lit = (fl < 0.5 ? step(0.25, wid) : step(year < 1900.0 ? 0.45 : 0.6, h1(wid * 17.3 + 0.7)));',
      '    roomRad = mix(room * deep, cloth * 0.8, cur) * (u_day * (fl < 0.5 ? 0.11 : 0.06) + (1.0 - u_day) * lit * (fl < 0.5 ? 2.4 : 1.7) * vec3(1.0, 0.72, 0.42));',
      // frame and glazing bars sit at the glass, so they shift against the reveal as you move
      '    fu = mix(fu, hg.x / gap + 0.5, inGlass); fy = mix(fy, hg.y / sh + lo, inGlass);',
      '    frame = inX * inY - smoothstep(0.5 - wide + 0.05, 0.5 - wide + 0.06, fu) * (1.0 - smoothstep(0.5 + wide - 0.06, 0.5 + wide - 0.05, fu)) * smoothstep(lo + 0.04, lo + 0.05, fy) * (1.0 - smoothstep(hi - 0.05, hi - 0.04, fy));',
      '    vec3 inside = fl < 0.5 ? vec3(0.02, 0.016, 0.012) + vec3(0.09, 0.07, 0.045) * step(0.55, wid) * (0.6 + 0.4 * sin(u * 3.0 + y * 2.0)) : vec3(0.004, 0.006, 0.009) + vec3(0.03, 0.022, 0.012) * wid;',
      '    vec3 reveal = mix(brick, pow(vec3(0.74, 0.71, 0.64), vec3(2.2)), 0.55) * 0.7;',
      // glazing bars: one upright and two across in old windows, one across in new
      '    float gx = (fu - 0.5) / wide, gy = (fy - lo) / (hi - lo);',
      '    float bars = year < 1920.0 && fl > 0.5 ? max(1.0 - smoothstep(0.0, 0.035, abs(gx)), max(1.0 - smoothstep(0.0, 0.025, abs(gy - 0.36)), 1.0 - smoothstep(0.0, 0.025, abs(gy - 0.68)))) : 1.0 - smoothstep(0.0, 0.02, abs(gy - 0.72));',
      '    bars *= fade;',
      '    vec3 trim = year < 1900.0 ? vec3(0.72, 0.70, 0.62) : vec3(0.03, 0.03, 0.035);',
      '    fb = clamp(frame * 4.0 + bars, 0.0, 1.0) * inGlass;',
      '    wall = mix(brick, mix(mix(reveal, glass, inGlass), trim, fb), win);',
      '    }',
      // a stone lintel over each upper window
      '    float lint = inX * step(hi, fy) * (1.0 - step(hi + 0.05, fy)) * step(0.5, fl) * step(y, eave - ground - 0.4) * (stone ? 0.0 : 1.0) * (year < 1920.0 ? 1.0 : 0.0);',
      '    wall = mix(wall, pow(vec3(0.78, 0.75, 0.68), vec3(2.2)), lint * fade);',
      // mortar courses, faint, near only
      '    float course = 1.0 - 0.07 * smoothstep(0.85, 1.0, fract(y / 0.075)) * fade * (1.0 - u_mat);',
      '    if (stone) {',
      // a low church: one row of tall round-headed windows, up to its eaves or nearly half its height (the registered eave is often a low aisle's); a tower: a row every 13 m
      '      bool low = eave - ground < 16.0; float su = fract(u / 4.2), sv = fract(y / 13.0), ay = low ? (y - 1.8) / max(max(eave - ground, (top - ground) * 0.45) - 3.2, 1.0) : (sv - 0.35) / 0.5;',
      '      float lx = abs(su - 0.5) / (low ? 0.12 : 0.11);',
      '      float arch = ay > 0.85 ? step(length(vec2(lx, (ay - 0.85) / 0.25)), 1.0) : step(lx, 1.0) * step(0.0, ay);',
      '      float stoneCourse = 1.0 - 0.12 * smoothstep(0.9, 1.0, fract(y / 0.6)) * fade;',
      '      wall = mix(brick * stoneCourse * (0.9 + 0.1 * smoothstep(0.0, 0.3, abs(su - 0.5))), pow(vec3(0.07, 0.07, 0.08), vec3(2.2)), arch * (low ? 1.0 : step(6.0, y)) * fade);',
      '      course = 1.0; wall = mix(wall, mt * (0.9 + 0.1 * smoothstep(0.0, 0.3, abs(su - 0.5))), u_mat * (1.0 - arch * (low ? 1.0 : step(6.0, y)) * fade));',
      '    }',
      '    if (!stone && fade > 0.02 && length(v_pos - u_eye) < 150.0) {',
      // weathering: soot and splash near the pavement, patchy variation across the wall, darker streaks below each sill
      'float pat = vn2(vec2(u, y) * 0.6 + seed * 3.0);',
      'float base = 1.0 - smoothstep(0.0, 1.6, y);',
      'float streak = (mid > 6.5 ? 0.0 : 1.0) * inX * step(0.5, fl) * smoothstep(lo, lo - 0.25, fy) * (1.0 - win) * (0.5 + 0.5 * h1(floor(u * 6.0) + seed));',
      'float dirt = clamp(base * 0.55 + (pat - 0.5) * 0.35 + streak * 0.35, -0.2, 0.7);',
      'vec3 grey = vec3(dot(wall, vec3(0.2126, 0.7152, 0.0722)));',
      'wall = mix(wall, mix(wall, grey, 0.4) * 0.6, max(dirt, 0.0) * (1.0 - win * inGlass)) * (1.0 - min(dirt, 0.0) * 0.4);',
      '}',
      '    if (!stone && mid < 1.5) wall = mix(vec3(dot(wall, vec3(0.2126, 0.7152, 0.0722))) * 1.02, wall, 0.82);',
      '    col = mix(avg, wall * course, fade);',
      '    vec3 nw = normalize(mix(n, nm, u_mat * fade * (1.0 - win)));',
      '    lA = col; lN = nw; lO = (0.55 + 0.45 * smoothstep(0.0, 3.0, y)) * (0.85 + 0.15 * clamp(y / 12.0, 0.0, 1.0)); doL = true;',
      // after dark some windows are lit: warmer and more of them in the old houses, shops all lit
      '    lAdd = (roomRad * (1.0 - frf) + env * frf * 1.1) * win * inGlass * (1.0 - fb) * fade * (stone ? 0.0 : 1.0);',
      '  }',
      '  if (doL) col = light(lA, lN, v_pos, lO) + lAdd;',
      '  if (fw > 0.0) col = mix(col, phc, fw);',
      '  if (u_tint > 0.0) col = mix(col, century(year) * (0.55 + 0.45 * max(dot(n, u_sun), 0.0)) * 1.4, u_tint);',
      '  if (abs(v_b2.w - u_pick) < 0.5) col = mix(col, vec3(1.0, 0.8, 0.3), 0.35);',
      '  o = vec4(finish(col, v_pos), 1.0);',
      '}',
    ].join('\n');
    var VS_G = [
      '#version 300 es', 'layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nor;',
      'uniform mat4 u_vp; out vec3 v_pos; out vec3 v_nor;',
      'void main() { v_pos = a_pos; v_nor = a_nor; gl_Position = u_vp * vec4(a_pos, 1.0); }',
    ].join('\n');
    var FS_G = [
      '#version 300 es', 'precision highp float;', 'in vec3 v_pos; in vec3 v_nor; uniform sampler2D u_photo;', LIGHT, 'out vec4 o;',
      'uniform float u_span; uniform float u_kerb; uniform float u_year; uniform sampler2D u_gc;',
      // 1 where the photo shows a roof whose building is later than the year: four nearest metres, blended
      'vec3 goneAt(vec2 p) { vec2 c = p + 349.5; ivec2 i = ivec2(floor(c)); vec2 f = fract(c); float g[4], h[4], r[4];',
      '  for (int k = 0; k < 4; k++) { vec4 t = texelFetch(u_ao, clamp(i + ivec2(k & 1, k >> 1), 0, 699), 0); float b = t.b * 255.0; g[k] = b > 0.5 && 1000.0 + (b - 1.0) * 4.1 > u_year ? 1.0 : 0.0; h[k] = g[k] * step(0.7, t.a); r[k] = g[k] * step(0.25, t.a) * (1.0 - step(0.7, t.a)); }',
      '  return smoothstep(0.2, 0.8, vec3(mix(mix(g[0], g[1], f.x), mix(g[2], g[3], f.x), f.y), mix(mix(h[0], h[1], f.x), mix(h[2], h[3], f.x), f.y), mix(mix(r[0], r[1], f.x), mix(r[2], r[3], f.x), f.y))); }',
      // red paving or grey, from the photo: positive where red; its zero line is where a kerb runs
      'float cls(vec2 p) { vec3 c = textureLod(u_photo, p / u_span + 0.5, 4.0).rgb; return c.r - c.b * 1.12; }',
      // the ground plan is 0.5 m cells: each pixel takes the class with the most bilinear weight among its four nearest cells, so edges run on smooth diagonals, not in steps
      'float classVote(float a, float b, float c, float d, vec2 w) { float wa = (1.0 - w.x) * (1.0 - w.y), wb = w.x * (1.0 - w.y), wc = (1.0 - w.x) * w.y, wd = w.x * w.y;',
      '  float sa = wa + (b == a ? wb : 0.0) + (c == a ? wc : 0.0) + (d == a ? wd : 0.0), sb = wb + (a == b ? wa : 0.0) + (c == b ? wc : 0.0) + (d == b ? wd : 0.0), sc = wc + (a == c ? wa : 0.0) + (b == c ? wb : 0.0) + (d == c ? wd : 0.0), sd = wd + (a == d ? wa : 0.0) + (b == d ? wb : 0.0) + (c == d ? wc : 0.0);',
      '  float k = a, m = sa; if (sb > m) { k = b; m = sb; } if (sc > m) { k = c; m = sc; } if (sd > m) { k = d; } return k; }',
      'void main() {',
      '  vec2 uv = vec2(v_pos.x / u_span + 0.5, v_pos.z / u_span + 0.5); vec3 ph = texture(u_photo, uv).rgb; vec3 n = normalize(v_nor);',
      '  float d = max(dot(n, u_sun), 0.0) * u_sunUp; float sh = d > 0.0 ? shadowAt(v_pos, n) : 0.0;',
      '  float near = 1.0 - smoothstep(6.0, 40.0, length(v_pos - u_eye));',
      // brick paving, laid in a herringbone-ish stretcher bond, only up close
      '  vec2 b = v_pos.xz * vec2(4.6, 9.2); b.x += step(1.0, mod(floor(b.y), 2.0)) * 0.5;',
      '  vec2 f = fract(b); float joint = smoothstep(0.0, 0.07, f.x) * smoothstep(1.0, 0.93, f.x) * smoothstep(0.0, 0.12, f.y) * smoothstep(1.0, 0.88, f.y);',
      '  float rnd = fract(sin(dot(floor(b), vec2(12.99, 78.23))) * 43758.5);',
      '  float pave = mix(1.0, (0.78 + 0.12 * rnd) * mix(0.72, 1.0, joint), near * step(0.05, n.y));',
      // up close the street is the material: red clinker in herringbone where the photo is red, grey where it is grey
      '  vec2 aoc = u_span < 800.0 ? texture(u_ao, vec2(v_pos.x / 700.0 + 0.5, v_pos.z / 700.0 + 0.5)).rg : vec2(0.0);',
      '  vec3 gc = u_year < 2025.0 && u_span < 800.0 ? goneAt(v_pos.xz) : vec3(0.0); float gone = gc.x, core = gc.y, ringRed = gc.z / max(gc.x - gc.y, 0.01); aoc.r *= 1.0 - gone;',
      '  vec2 ep = v_pos.xz * 0.21; vec2 ei = floor(ep), ef = fract(ep); ef = ef * ef * (3.0 - 2.0 * ef); float e00 = fract(sin(dot(ei, vec2(12.99, 78.23))) * 43758.5), e10 = fract(sin(dot(ei + vec2(1.0, 0.0), vec2(12.99, 78.23))) * 43758.5), e01 = fract(sin(dot(ei + vec2(0.0, 1.0), vec2(12.99, 78.23))) * 43758.5), e11 = fract(sin(dot(ei + 1.0, vec2(12.99, 78.23))) * 43758.5);',
      '  float en = mix(mix(e00, e10, ef.x), mix(e01, e11, ef.x), ef.y); vec3 earth = mix(vec3(0.080, 0.068, 0.050), vec3(0.066, 0.066, 0.046), en);',
      // bare earth only on the building's own metres; the 2 m ring that hides the photo's overhanging roof is street
      '  vec3 ringC = vec3(0.098, 0.098, 0.102); if (gc.z > 0.0) { vec3 m8 = matAvg(8.0); ringC = mix(ringC, m8 / max(dot(m8, vec3(0.2126, 0.7152, 0.0722)), 0.01) * 0.125 * vec3(0.80, 0.68, 0.66), clamp(ringRed, 0.0, 1.0)); }',
      '  earth = mix(ringC, earth, core);',
      // going back in time: the photo's shadows were cast by buildings that may not stand yet, so the streets take the paving's own colour at every distance (grass keeps the photo)
      '  float past = u_span < 800.0 ? smoothstep(2024.0, 1980.0, u_year) : 0.0;',
      // under a crown the photo shows leaves: take the street's grey there instead
      '  vec3 grey = vec3(dot(ph, vec3(0.2126, 0.7152, 0.0722))) * vec3(0.98, 0.99, 1.0); ph = mix(ph, grey * 1.1, aoc.g);',
      '  vec3 phb = textureLod(u_photo, uv, 5.0).rgb; phb = mix(phb, vec3(dot(phb, vec3(0.2126, 0.7152, 0.0722))) * 1.1, aoc.g); phb = mix(phb, earth, gone); ph = mix(ph, earth, gone); float GL = phb.r > phb.b * 1.12 ? 8.0 : 10.0; vec2 guv = vec2(v_pos.x, -v_pos.z) / 1.4; float dist = length(v_pos - u_eye); vec2 gdx = dFdx(guv), gdy = dFdy(guv);',
      // past ~135 m the paving's grain is below a pixel: those pixels skip the material lookups
      '  float flat_ = step(0.05, n.y) * step(u_span, 800.0) * u_mat * (1.0 - smoothstep(120.0, 150.0, dist));',
      // the city's ground plan: 1 street, 2 concrete sidewalk, 3 brick sidewalk, 4 asphalt sidewalk, 5 plaza, 6 tree well, 7 driveway, 8 island; 0 inside a parcel (the photo decides)
      '  float gk = 0.0, cd = 9.0, lw = 0.0; if (u_span < 800.0) { vec2 gq = (v_pos.xz + 350.0) * 2.0 - 0.5; ivec2 g0 = ivec2(floor(gq)); vec2 gw = fract(gq); if (length(v_pos - u_eye) > 90.0) gk = floor(texelFetch(u_gc, clamp(ivec2(gq + 0.5), 0, 1399), 0).r * 255.0 + 0.5); else { float k00 = floor(texelFetch(u_gc, clamp(g0, 0, 1399), 0).r * 255.0 + 0.5), k10 = floor(texelFetch(u_gc, clamp(g0 + ivec2(1, 0), 0, 1399), 0).r * 255.0 + 0.5), k01 = floor(texelFetch(u_gc, clamp(g0 + ivec2(0, 1), 0, 1399), 0).r * 255.0 + 0.5), k11 = floor(texelFetch(u_gc, clamp(g0 + ivec2(1, 1), 0, 1399), 0).r * 255.0 + 0.5); gk = classVote(k00, k10, k01, k11, gw); } vec3 gcs = texture(u_gc, (v_pos.xz + 350.0) / 700.0).rgb; cd = gcs.g * 2.55; lw = gk < 0.5 ? smoothstep(0.3, 0.7, gcs.b) * (1.0 - gone) * (1.0 - core) : 0.0; }',
      '  bool asph = gk > 0.5 && gk < 1.5 || gk > 3.5 && gk < 4.5 || gk > 6.5 && gk < 7.5; bool brk = gk > 2.5 && gk < 3.5 || gk > 4.5 && gk < 5.5; bool well = gk > 5.5 && gk < 6.5;',
      '  bool stair = gk > 8.5 && gk < 9.5;',
      '  if (gk > 0.5) GL = asph ? 9.0 : brk ? 8.0 : stair ? 5.0 : 10.0; else if (u_span < 800.0 && gone < 0.5) GL = 12.0;',
      // lawn, from the city's 2025 photo: grass colour at every distance (the photo is a bare spring), the photo's light and shade kept
      '  if (gk < 0.5 && u_span < 800.0 && gone < 0.5) { vec3 pa = matAvg(12.0); pa = pa / max(dot(pa, vec3(0.2126, 0.7152, 0.0722)), 0.01) * 0.13 * vec3(1.08, 1.0, 0.86); ph = mix(ph, pa * clamp(dot(ph, vec3(0.2126, 0.7152, 0.0722)) / max(dot(phb, vec3(0.2126, 0.7152, 0.0722)), 0.02), 0.55, 1.3), (1.0 - lw) * (1.0 - core) * 0.7); }',
      '  if (lw > 0.0) { vec3 ga = matAvg(11.0); vec3 lf = ga / max(dot(ga, vec3(0.2126, 0.7152, 0.0722)), 0.01) * 0.085 * (0.82 + 0.36 * en) * clamp(dot(phb, vec3(0.2126, 0.7152, 0.0722)) / 0.24, 0.75, 1.25); ph = mix(ph, lf * clamp(dot(ph, vec3(0.2126, 0.7152, 0.0722)) / max(dot(phb, vec3(0.2126, 0.7152, 0.0722)), 0.02), 0.55, 1.3), lw * 0.9); }',
      '  float lawn = lw;',
      '  vec3 grain = vec3(pave);',
      '  if (flat_ > 0.0) {',
      '    if (gone > 0.5) GL = ringRed > 0.5 && core < 0.5 ? 8.0 : 10.0;',
      // the curb: a granite band on the sidewalk side of the mapped curb line, a dark gutter on the street side
      '    float kerb = (gk > 1.5 ? 1.0 - smoothstep(0.13, 0.17, cd) : 0.0) * (1.0 - smoothstep(40.0, 70.0, dist)) * (1.0 - gone) * u_kerb; float edge = cd;',
      '    float gutter = (gk > 0.5 && gk < 1.5 ? 1.0 - smoothstep(0.03, 0.35, cd) : 0.0) * (1.0 - smoothstep(40.0, 70.0, dist));',
      '    float gs = GL > 11.5 ? 2.2 : 1.0; vec3 mc = textureGrad(u_mc, vec3(guv * gs, GL), gdx * gs, gdy * gs).rgb, ma = matAvg(GL); vec3 det = clamp(mc / ma, 0.0, 2.5);',
      '    vec3 gm = textureGrad(u_mn, vec3(guv * gs, GL), gdx * gs, gdy * gs).xyz * 2.0 - 1.0; vec3 gn = normalize(vec3(1.0, 0.0, 0.0) * gm.x + vec3(0.0, 0.0, -1.0) * gm.y + n * gm.z);',
      '    float bump = clamp((0.4 + 0.6 * max(dot(gn, u_sun), 0.0)) / (0.4 + 0.6 * max(dot(n, u_sun), 0.0)), 0.55, 1.6);',
      '    grain = mix(grain, det * mix(1.0, bump, u_sunUp), flat_);',
      // near the eye the paving's own colour takes over from the blurry photo; its brightness only leans on the photo, whose shadows were cast by another sun
      '    float lp = mix(stair ? 0.2 : GL > 11.5 ? 0.13 : GL > 9.5 ? 0.2 : GL > 8.5 ? 0.075 : 0.125, dot(phb, vec3(0.2126, 0.7152, 0.0722)) * 1.1, 0.3 * (1.0 - past)); vec3 own = mc / max(dot(ma, vec3(0.2126, 0.7152, 0.0722)), 0.01) * clamp(lp, 0.04, 0.5);',
      '    float nearM = mix(1.0 - smoothstep(60.0, 130.0, dist), 1.0, past) * flat_ * 0.95 * (1.0 - past * smoothstep(0.0, 0.03, phb.g - max(phb.r, phb.b) * 1.05) * (1.0 - gone)) * max(max(step(0.5, gk), core), step(gone, 0.5) * step(u_span, 800.0));',
      '    own *= GL > 11.5 ? vec3(1.08, 1.0, 0.86) : GL > 8.5 ? vec3(1.0) : vec3(0.80, 0.68, 0.66); if (well) own = vec3(0.055, 0.04, 0.028) * (0.8 + 0.4 * en); if (stair) own = vec3(dot(own, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.6, 1.58, 1.52); own = mix(own, earth, core);',
      // paint on the street (lane lines, crosswalks) stays from the photo: whatever is much lighter than asphalt
      '    float pl = dot(texture(u_photo, uv).rgb, vec3(0.2126, 0.7152, 0.0722)); float pw = fwidth(pl) + 0.006;',
      // crisp edges, flat worn paint: the photo only says where; the asphalt's own grain shows through it
      '    float paint = asph ? smoothstep(0.42 - pw, 0.42 + pw, pl) * smoothstep(0.08, 0.16, pl - dot(phb, vec3(0.2126, 0.7152, 0.0722))) : 0.0; own = mix(own, vec3(0.50, 0.50, 0.47) * clamp(dot(det, vec3(0.333)), 0.7, 1.15), paint * 0.9);',
      '    if (lw > 0.0) { vec3 gc2 = textureGrad(u_mc, vec3(guv * 1.6, 11.0), gdx * 1.6, gdy * 1.6).rgb, ga = matAvg(11.0); vec3 gn2 = textureGrad(u_mn, vec3(guv * 1.6, 11.0), gdx * 1.6, gdy * 1.6).xyz * 2.0 - 1.0; float gb = clamp((0.4 + 0.6 * max(dot(normalize(vec3(gn2.x, gn2.z, -gn2.y)), u_sun), 0.0)) / (0.4 + 0.6 * max(dot(n, u_sun), 0.0)), 0.6, 1.5);',
      '      vec3 lc = ga * pow(clamp(gc2 / ga, 0.0, 3.0), vec3(1.7)) / max(dot(ga, vec3(0.2126, 0.7152, 0.0722)), 0.01) * 0.085 * (0.82 + 0.36 * en) * clamp(dot(phb, vec3(0.2126, 0.7152, 0.0722)) / 0.24, 0.75, 1.25) * mix(1.0, gb, u_sunUp); own = mix(own, lc, lw); }',
      '    ph = mix(ph, own, nearM); grain = mix(grain, vec3(mix(1.0, bump, u_sunUp)), nearM); grain = mix(grain, vec3(1.0), core);',
      // the kerb: a light granite band, a hairline joint along its edges
      '    float kj = smoothstep(0.11, 0.14, edge); vec3 granite = vec3(0.30, 0.30, 0.29) * (0.9 + 0.2 * fract(sin(floor(dot(v_pos.xz, vec2(1.0))) * 12.9) * 4375.5));',
      '    ph = mix(ph, granite * (1.0 - 0.45 * kj), kerb); grain = mix(grain, vec3(1.0), kerb); ph *= 1.0 - 0.45 * gutter;',
      '  }',
      '  float grass = max(smoothstep(0.0, 0.03, phb.g - max(phb.r, phb.b) * 1.05) * (1.0 - gone), lw);',
      '  if (past > 0.0 && flat_ < 1.0) { vec3 ma = matAvg(GL); vec3 own = ma / max(dot(ma, vec3(0.2126, 0.7152, 0.0722)), 0.01) * (GL > 9.5 ? 0.2 : GL > 8.5 ? 0.075 : 0.125) * (GL > 8.5 ? vec3(1.0) : vec3(0.80, 0.68, 0.66)); own = mix(own, earth, core); ph = mix(ph, own, past * 0.95 * (1.0 - flat_) * step(0.05, n.y) * (1.0 - grass) * max(step(0.5, gk), core)); }',
      '  float ao = 1.0 - 0.5 * aoc.r * step(0.05, n.y) * step(u_span, 800.0) * u_mat;',
            // the photo was taken in its own light: here only this sun's shadows decide, at a real sun-to-shade ratio (about 3:1), shade lit blue by the sky
      '  float sl = sh * clamp(d / max(u_sun.y * u_sunUp, 0.05), 0.0, 1.3);',
      '  vec3 col = ph * grain * mix(vec3(0.36, 0.38, 0.42), vec3(1.14, 1.12, 1.08), sl) * 1.04 * ao;',
      '  col = col * mix(vec3(0.07, 0.08, 0.12), vec3(1.0), u_day) + ph * grain * lampLight(v_pos, n) * 0.9;',
      '  o = vec4(finish(col, v_pos), 1.0);',
      '}',
    ].join('\n');
    var VS_W = ['#version 300 es', 'layout(location=0) in vec3 a_pos; uniform mat4 u_vp; out vec3 v_pos;', 'void main() { v_pos = a_pos; gl_Position = u_vp * vec4(a_pos, 1.0); }'].join('\n');
    var FS_W = [
      '#version 300 es', 'precision highp float;', 'in vec3 v_pos; uniform float u_t; uniform sampler2D u_photo;', LIGHT, 'out vec4 o;',
      'void main() {',
      '  vec2 q = v_pos.xz; float t = u_t * 0.6;',
      '  vec3 n = normalize(vec3(0.05 * sin(q.x * 1.7 + t) + 0.04 * sin(q.y * 2.3 - t * 1.3) + 0.02 * sin((q.x + q.y) * 4.1 + t * 2.0), 1.0, 0.05 * cos(q.y * 1.9 + t * 0.8) + 0.03 * sin(q.x * 3.1 - t)));',
      '  vec3 v = normalize(u_eye - v_pos); vec3 r = reflect(-v, n);',
      '  float fr = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);',
      '  vec3 sky = mix(u_haze, u_sky, clamp(r.y * 1.6, 0.0, 1.0));',
      '  vec3 deep = vec3(0.07, 0.10, 0.07);',
      '  float sh = shadowAt(v_pos, vec3(0, 1, 0));',
      '  vec3 col = mix(deep * (0.5 + 0.5 * sh), sky * (0.65 + 0.35 * sh), fr);',
      '  col += vec3(1.0, 0.9, 0.7) * pow(max(dot(r, u_sun), 0.0), 220.0) * 3.0 * sh * u_sunUp;',
      '  o = vec4(finish(col, v_pos), 1.0);',
      '}',
    ].join('\n');
    var VS_S = ['#version 300 es', 'layout(location=0) in vec3 a_pos; layout(location=2) in vec4 a_k; uniform mat4 u_svp; uniform float u_year; uniform float u_yk;',
      'void main() { float yr = u_yk > 1.5 ? floor(a_k.w) : u_yk > 0.5 ? a_k.x : 0.0; gl_Position = yr > u_year ? vec4(2.0, 2.0, 2.0, 1.0) : u_svp * vec4(a_pos, 1.0); }'].join('\n');
    var FS_S = ['#version 300 es', 'precision mediump float;', 'void main() {}'].join('\n');
    var VS_SKY = [
      '#version 300 es', 'uniform mat4 u_ivp; out vec3 v_dir;',
      'void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0; vec4 a = u_ivp * vec4(p, 1.0, 1.0); v_dir = a.xyz / a.w; gl_Position = vec4(p, 1.0, 1.0); }',
    ].join('\n');
    var FS_SKY = [
      '#version 300 es', 'precision highp float;', 'in vec3 v_dir; uniform vec3 u_sky; uniform vec3 u_haze; uniform vec3 u_sun; uniform vec3 u_eye; out vec4 o;',
      'void main() {',
      '  vec3 d = normalize(v_dir - u_eye); float h = clamp(d.y, -0.1, 1.0);',
      '  vec3 c = mix(u_haze, u_sky, pow(clamp(h * 2.2, 0.0, 1.0), 0.6));',
      '  float s = max(dot(d, u_sun), 0.0); c += vec3(1.0, 0.88, 0.7) * (pow(s, 800.0) * 4.0 + pow(s, 12.0) * 0.18);',
      // a few soft cumulus bands
      '  vec2 q = d.xz / max(d.y, 0.05) * 0.6; float cl = sin(q.x * 1.3) * sin(q.y * 1.1 + 1.7) + 0.5 * sin(q.x * 2.9 + q.y * 2.1);',
      '  c = mix(c, vec3(0.97, 0.97, 0.99), smoothstep(0.55, 1.2, cl) * smoothstep(0.02, 0.25, d.y) * 0.55);',
      '  c = c / (1.0 + c * 0.35); o = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);',
      '}',
    ].join('\n');
    // trees: bark limbs and leaf cards; leaves cut out of the atlas, the crown sways in the wind, trees planted after the year are gone
    var TREE_VS = [
      'layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nor; layout(location=2) in vec4 a_col; layout(location=3) in vec4 a_ex;',
      'uniform float u_t; uniform float u_year; uniform float u_wind;',
      'vec3 sway(vec3 p) { float w = a_ex.w * a_ex.w * u_wind; vec2 ph = p.xz * vec2(0.13, 0.11);',
      '  vec3 o = vec3(sin(u_t * 1.1 + ph.x) + 0.4 * sin(u_t * 2.3 + ph.y), 0.0, cos(u_t * 0.9 + ph.y) + 0.4 * sin(u_t * 1.9 + ph.x)) * 0.09 * w;',
      '  if (a_ex.z >= 0.0) o += vec3(sin(u_t * 7.0 + dot(p, vec3(3.1, 1.7, 2.3))), sin(u_t * 6.1 + dot(p, vec3(1.3, 2.9, 0.7))), 0.0) * 0.035 * u_wind;',
      '  return p + o; }',
      'bool gone() { return a_col.w > u_year && a_col.w > 0.0; }',
    ].join('\n');
    var VS_T = ['#version 300 es', 'invariant gl_Position;', TREE_VS, 'uniform mat4 u_vp; out vec3 v_pos; out vec3 v_nor; out vec3 v_col; out vec4 v_ex;',
      'void main() { v_pos = sway(a_pos); v_nor = a_nor; v_col = a_col.rgb; v_ex = a_ex; gl_Position = gone() ? vec4(2.0, 2.0, 2.0, 1.0) : u_vp * vec4(v_pos, 1.0); }'].join('\n');
    var FS_T = [
      '#version 300 es', 'precision highp float;', 'in vec3 v_pos; in vec3 v_nor; in vec3 v_col; in vec4 v_ex;', LIGHT, 'uniform sampler2D u_leaf; out vec4 o;',
      'float th(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
      'float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(th(i), th(i + vec2(1, 0)), f.x), mix(th(i + vec2(0, 1)), th(i + vec2(1, 1)), f.x), f.y); }',
      'void main() {',
      '  vec3 n = normalize(v_nor); vec3 V = normalize(u_eye - v_pos);',
      '  if (v_ex.z < -0.5) {',
      // bark: furrows up the trunk, or the plane tree's flaking patches
      '    if (dot(n, V) < 0.0) n = -n; vec2 b = v_ex.xy * vec2(6.0, 1.0); vec3 c = v_col;',
      '    if (v_ex.z < -1.5) { float f = vn(b * vec2(0.9, 1.4)) + 0.5 * vn(b * 2.3); c = mix(vec3(0.36, 0.38, 0.28), vec3(0.78, 0.74, 0.58), smoothstep(0.55, 0.85, f)); }',
      '    else c *= 0.75 + 0.5 * vn(vec2(b.x * 3.0, b.y * 0.6)) * vn(vec2(b.x * 7.0, b.y * 2.0));',
      '    o = vec4(finish(light(pow(c, vec3(2.2)), n, v_pos, 0.8), v_pos), 1.0); return;',
      '  }',
      '  vec2 uv = (clamp(v_ex.xy, 0.0, 1.0) + vec2(mod(v_ex.z, 2.0), floor(v_ex.z / 2.0))) * 0.5;',
      '  vec4 t = texture(u_leaf, uv); float dist = length(u_eye - v_pos);',
      // far away the mipmaps thin the leaves out; lower the cut so the crowns stay full
      '  if (t.a < mix(0.5, 0.18, smoothstep(15.0, 120.0, dist))) discard;',
      '  vec3 alb = pow(v_col * (0.5 + 0.55 * t.r), vec3(2.2));',
      '  float d = (dot(n, u_sun) * 0.6 + 0.4); d = max(d, 0.0) * u_sunUp; float sh = d > 0.0 ? shadowAt(v_pos, n) : 0.0;',
      '  vec3 amb = mix(vec3(0.30, 0.32, 0.26), u_sky, 0.45 + 0.4 * n.y) * (0.12 + 0.88 * u_day);',
      // sunlight through the leaves when you look up toward the sun
      '  float back = pow(max(dot(-V, u_sun), 0.0), 4.0) * u_sunUp * sh;',
      '  vec3 c = alb * (amb * 0.8 + vec3(1.0, 0.93, 0.80) * 1.25 * d * sh + lampLight(v_pos, n)) + alb * vec3(0.9, 1.0, 0.4) * back * 0.9;',
      '  o = vec4(finish(c, v_pos), 1.0);',
      '}',
    ].join('\n');
    var VS_TS = ['#version 300 es', TREE_VS, 'uniform mat4 u_svp; out vec4 v_ex;', 'void main() { v_ex = a_ex; gl_Position = gone() ? vec4(2.0, 2.0, 2.0, 1.0) : u_svp * vec4(a_pos, 1.0); }'].join('\n');
    var FS_TS = ['#version 300 es', 'precision highp float;', 'in vec4 v_ex; uniform sampler2D u_leaf; out vec4 o;',
      'void main() { if (v_ex.z > -0.5) { vec2 uv = (clamp(v_ex.xy, 0.0, 1.0) + vec2(mod(v_ex.z, 2.0), floor(v_ex.z / 2.0))) * 0.5; if (texture(u_leaf, uv).a < 0.4) discard; } o = vec4(1.0); }'].join('\n');
    this.pTS = ctx.program(VS_TS, FS_TS);
    // leaves in two passes: depth only with the cut-out, then colour with no discard, so each pixel is lit once
    this.pTD = ctx.program(VS_T, FS_T);
    this.pT = ctx.program(VS_T, FS_T.replace(/  if \(t\.a < mix\(0\.5, 0\.18[^\n]*discard;\n/, ''));
    this.pTZ = ctx.program(VS_T, ['#version 300 es', 'precision highp float;', 'in vec3 v_pos; in vec4 v_ex; uniform sampler2D u_leaf; uniform vec3 u_eye; out vec4 o;',
      'void main() { if (v_ex.z > -0.5) { vec2 uv = (clamp(v_ex.xy, 0.0, 1.0) + vec2(mod(v_ex.z, 2.0), floor(v_ex.z / 2.0))) * 0.5;',
      '  if (texture(u_leaf, uv).a < mix(0.5, 0.18, smoothstep(15.0, 120.0, length(u_eye - v_pos)))) discard; } o = vec4(0.0); }'].join('\n'));
    var VS_P = ['#version 300 es', 'layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nor; layout(location=2) in vec4 a_col;', 'uniform mat4 u_vp; uniform float u_year; out vec3 v_pos; out vec3 v_nor; out vec4 v_col;', 'void main() { v_pos = a_pos; v_nor = a_nor; float yr = floor(a_col.w); v_col = vec4(a_col.rgb, a_col.w - yr); gl_Position = yr > u_year ? vec4(2.0, 2.0, 2.0, 1.0) : u_vp * vec4(a_pos, 1.0); }'].join('\n');
    var FS_P = [
      '#version 300 es', 'precision highp float;', 'in vec3 v_pos; in vec3 v_nor; in vec4 v_col;', LIGHT, 'out vec4 o;',
      'void main() {',
      '  vec3 n = normalize(v_nor); if (dot(n, u_eye - v_pos) < 0.0) n = -n;',
      '  vec3 alb = pow(v_col.rgb, vec3(2.2));',
      // glass and lamps: a sky sheen by day, a warm glow as the sun goes down
      '  vec3 c = light(alb, n, v_pos, 0.9);',
      '  float glow = v_col.a * (1.0 - u_day * 0.9);',
      '  c = mix(c, vec3(1.0, 0.72, 0.38) * 2.2 * v_col.a, glow);',
      '  o = vec4(finish(c, v_pos), 1.0);',
      '}',
    ].join('\n');
    this.pP = ctx.program(VS_P, FS_P);
    var VS_I = [
      '#version 300 es',
      'layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_nor; layout(location=2) in vec4 a_col; layout(location=3) in vec4 i_p; layout(location=4) in vec4 i_q;',
      'uniform mat4 u_vp; uniform float u_anim; out vec3 v_pos; out vec3 v_nor; out vec4 v_col; out float v_seed; out float v_ly;',
      'vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }',
      'void main() {',
      '  vec3 p = a_pos, n = a_nor; float part = a_col.a; v_ly = part > 29.5 ? length(a_pos.xz / vec2(0.55, 0.32)) : a_pos.y;',
      // arms and legs swing from hip and shoulder, opposite arm with each leg
      '  if (u_anim > 0.5 && part > 0.5 && part < 4.5) {',
      '    float sg = (part < 1.5 || (part > 3.5 && part < 4.5)) ? 1.0 : -1.0; float amp = part < 2.5 ? 0.42 : 0.32; float sw = sin(i_q.x) * amp * sg;',
      '    float py = part < 2.5 ? 0.92 : 1.42; p.xy = rot(p.xy - vec2(0.0, py), sw) + vec2(0.0, py); n.xy = rot(n.xy, sw);',
      '  }',
      '  if (u_anim > 0.5) p.y += abs(sin(i_q.x)) * 0.025;',
      '  p.yz = rot(p.yz, i_q.w); n.yz = rot(n.yz, i_q.w);',
      '  p *= i_q.y;',
      '  float h = i_p.w; vec2 xz = rot(p.xz, h); vec2 nxz = rot(n.xz, h);',
      '  v_pos = vec3(xz.x, p.y, xz.y) + i_p.xyz; v_nor = part > 29.5 ? vec3(a_pos.x / 0.8, 0.0, a_pos.z / 0.45) : vec3(nxz.x, n.y, nxz.y); v_col = a_col; v_seed = i_q.z;',
      '  gl_Position = u_vp * vec4(v_pos, 1.0);',
      '}',
    ].join('\n');
    var FS_I = [
      '#version 300 es', 'precision highp float;', 'in vec3 v_pos; in vec3 v_nor; in vec4 v_col; in float v_seed; in float v_ly;', LIGHT, 'out vec4 o;',
      'float hh(float n) { return fract(sin(n * 78.233) * 43758.5453); }',
      'vec3 pal(float r, vec3 a, vec3 b, vec3 c, vec3 d, vec3 e) { return r < 0.2 ? a : r < 0.4 ? b : r < 0.6 ? c : r < 0.8 ? d : e; }',
      'void main() {',
      '  float part = v_col.a; if (part > 29.5) { o = vec4(0.0, 0.0, 0.0, (1.0 - smoothstep(0.1, 1.0, length(v_nor.xz))) * (0.35 + 0.3 * u_sunUp)); return; }',
      '  vec3 n = normalize(v_nor); if (dot(n, u_eye - v_pos) < 0.0) n = -n; float s = v_seed; vec3 c = v_col.rgb;',
      '  if (part < 0.5 || (part > 2.5 && part < 4.5)) c = hh(s * 3.1) < 0.5 ? pal(hh(s * 7.7), vec3(0.12, 0.16, 0.30), vec3(0.85, 0.85, 0.82), vec3(0.06), vec3(0.55, 0.12, 0.10), vec3(0.35, 0.36, 0.20)) : pal(hh(s * 5.3), vec3(0.45), vec3(0.70, 0.55, 0.18), vec3(0.50, 0.62, 0.75), vec3(0.15, 0.35, 0.25), vec3(0.70, 0.62, 0.50));',
      '  else if (part < 2.5) c = v_ly < 0.1 ? vec3(0.12, 0.08, 0.06) : pal(hh(s * 2.9), vec3(0.16, 0.22, 0.36), vec3(0.05), vec3(0.30), vec3(0.62, 0.55, 0.42), vec3(0.10, 0.12, 0.20));',
      '  else if (part < 5.5) c = mix(vec3(0.92, 0.74, 0.62), vec3(0.40, 0.26, 0.18), hh(s * 4.4) * hh(s * 1.7) * 1.4);',
      '  else if (part < 6.5) c = pal(hh(s * 6.1), vec3(0.08, 0.06, 0.05), vec3(0.35, 0.22, 0.12), vec3(0.75, 0.60, 0.38), vec3(0.55), vec3(0.15, 0.10, 0.07));',
      '  else if (part > 9.5 && part < 10.5) c = pal(hh(s * 9.7), vec3(0.04), vec3(0.07, 0.18, 0.12), vec3(0.07, 0.10, 0.20), vec3(0.45, 0.08, 0.06), hh(s * 2.2) < 0.5 ? vec3(0.80, 0.78, 0.70) : vec3(0.10, 0.30, 0.32));',
      '  else if (part > 20.5) c = pal(hh(s * 3.3), vec3(0.85, 0.82, 0.72), vec3(0.55, 0.10, 0.08), vec3(0.12, 0.30, 0.20), vec3(0.10, 0.14, 0.28), vec3(0.90, 0.90, 0.88));',
      '  vec3 alb = pow(c, vec3(2.2));',
      '  vec3 col = light(alb, n, v_pos, 0.85);',
      '  if (part > 12.5 && part < 13.5) col += pow(max(dot(reflect(-normalize(u_eye - v_pos), n), u_sun), 0.0), 30.0) * 0.6 * u_sunUp;',
      '  o = vec4(finish(col, v_pos), 1.0);',
      '}',
    ].join('\n');
    this.pI = ctx.program(VS_I, FS_I);
    var FS_Q = [
      '#version 300 es', 'precision highp float;', 'in vec3 v_pos; in vec3 v_nor;', LIGHT, 'out vec4 o;',
      'void main() {',
      '  vec3 n = normalize(v_nor); if (dot(n, u_eye - v_pos) < 0.0) n = -n; vec2 t = normalize(vec2(-n.z, n.x) + 1e-5); float u = dot(v_pos.xz, t);',
      '  vec2 b = vec2(u * 4.5, v_pos.y * 13.0); b.x += step(1.0, mod(floor(b.y), 2.0)) * 0.5; vec2 f = fract(b);',
      '  float j = smoothstep(0.0, 0.06, f.x) * smoothstep(1.0, 0.94, f.x) * smoothstep(0.0, 0.1, f.y) * smoothstep(1.0, 0.9, f.y);',
      '  float rnd = fract(sin(dot(floor(b), vec2(12.99, 78.23))) * 43758.5);',
      '  float wet = 1.0 - smoothstep(0.6, 1.6, v_pos.y);',
      '  vec3 alb = pow(mix(vec3(0.62, 0.58, 0.52), vec3(0.42, 0.18, 0.12) * (0.85 + 0.3 * rnd), j), vec3(2.2));',
      '  vec2 quv = vec2(-u, v_pos.y) / 1.15; alb = mix(alb, matC(quv, 0.0) * 0.9, u_mat) * mix(1.0, 0.45, wet);',
      '  vec3 qn = normalize(mix(n, matN(quv, 0.0, n, -vec3(t.x, 0.0, t.y), vec3(0.0, 1.0, 0.0)), u_mat));',
      '  o = vec4(finish(light(alb, qn, v_pos, 0.8), v_pos), 1.0);',
      '}',
    ].join('\n');
    this.pQ = ctx.program(VS_G, FS_Q);
    this.pB = ctx.program(VS_B, FS_B); this.pG = ctx.program(VS_G, FS_G); this.pW = ctx.program(VS_W, FS_W);
    this.pS = ctx.program(VS_S, FS_S); this.pSky = ctx.program(VS_SKY, FS_SKY);
    this.emptyVao = gl.createVertexArray();
  },
  shadowSetup: function () {
    var gl = this.gl, S = 4096;
    this.sTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.sTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, S, S);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.sFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.sFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.sTex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.sSize = S; this.shadowKey = null;
  },

  // ---- matrices ----------------------------------------------------------------------
  M: {
    mul: function (a, b) { var o = new Array(16); for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
    persp: function (fov, asp, n, f) { var t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; },
    ortho: function (l, r, b, t, n, f) { return [2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]; },
    look: function (e, c, up) {
      var z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]], l = Math.hypot(z[0], z[1], z[2]); z = [z[0] / l, z[1] / l, z[2] / l];
      var x = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]]; l = Math.hypot(x[0], x[1], x[2]) || 1; x = [x[0] / l, x[1] / l, x[2] / l];
      var y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1];
    },
    inv: function (m) {
      var a = m, o = new Array(16);
      o[0] = a[5] * a[10] * a[15] - a[5] * a[11] * a[14] - a[9] * a[6] * a[15] + a[9] * a[7] * a[14] + a[13] * a[6] * a[11] - a[13] * a[7] * a[10];
      o[4] = -a[4] * a[10] * a[15] + a[4] * a[11] * a[14] + a[8] * a[6] * a[15] - a[8] * a[7] * a[14] - a[12] * a[6] * a[11] + a[12] * a[7] * a[10];
      o[8] = a[4] * a[9] * a[15] - a[4] * a[11] * a[13] - a[8] * a[5] * a[15] + a[8] * a[7] * a[13] + a[12] * a[5] * a[11] - a[12] * a[7] * a[9];
      o[12] = -a[4] * a[9] * a[14] + a[4] * a[10] * a[13] + a[8] * a[5] * a[14] - a[8] * a[6] * a[13] - a[12] * a[5] * a[10] + a[12] * a[6] * a[9];
      o[1] = -a[1] * a[10] * a[15] + a[1] * a[11] * a[14] + a[9] * a[2] * a[15] - a[9] * a[3] * a[14] - a[13] * a[2] * a[11] + a[13] * a[3] * a[10];
      o[5] = a[0] * a[10] * a[15] - a[0] * a[11] * a[14] - a[8] * a[2] * a[15] + a[8] * a[3] * a[14] + a[12] * a[2] * a[11] - a[12] * a[3] * a[10];
      o[9] = -a[0] * a[9] * a[15] + a[0] * a[11] * a[13] + a[8] * a[1] * a[15] - a[8] * a[3] * a[13] - a[12] * a[1] * a[11] + a[12] * a[3] * a[9];
      o[13] = a[0] * a[9] * a[14] - a[0] * a[10] * a[13] - a[8] * a[1] * a[14] + a[8] * a[2] * a[13] + a[12] * a[1] * a[10] - a[12] * a[2] * a[9];
      o[2] = a[1] * a[6] * a[15] - a[1] * a[7] * a[14] - a[5] * a[2] * a[15] + a[5] * a[3] * a[14] + a[13] * a[2] * a[7] - a[13] * a[3] * a[6];
      o[6] = -a[0] * a[6] * a[15] + a[0] * a[7] * a[14] + a[4] * a[2] * a[15] - a[4] * a[3] * a[14] - a[12] * a[2] * a[7] + a[12] * a[3] * a[6];
      o[10] = a[0] * a[5] * a[15] - a[0] * a[7] * a[13] - a[4] * a[1] * a[15] + a[4] * a[3] * a[13] + a[12] * a[1] * a[7] - a[12] * a[3] * a[5];
      o[14] = -a[0] * a[5] * a[14] + a[0] * a[6] * a[13] + a[4] * a[1] * a[14] - a[4] * a[2] * a[13] - a[12] * a[1] * a[6] + a[12] * a[2] * a[5];
      o[3] = -a[1] * a[6] * a[11] + a[1] * a[7] * a[10] + a[5] * a[2] * a[11] - a[5] * a[3] * a[10] - a[9] * a[2] * a[7] + a[9] * a[3] * a[6];
      o[7] = a[0] * a[6] * a[11] - a[0] * a[7] * a[10] - a[4] * a[2] * a[11] + a[4] * a[3] * a[10] + a[8] * a[2] * a[7] - a[8] * a[3] * a[6];
      o[11] = -a[0] * a[5] * a[11] + a[0] * a[7] * a[9] + a[4] * a[1] * a[11] - a[4] * a[3] * a[9] - a[8] * a[1] * a[7] + a[8] * a[3] * a[5];
      o[15] = a[0] * a[5] * a[10] - a[0] * a[6] * a[9] - a[4] * a[1] * a[10] + a[4] * a[2] * a[9] + a[8] * a[1] * a[6] - a[8] * a[2] * a[5];
      var det = a[0] * o[0] + a[1] * o[4] + a[2] * o[8] + a[3] * o[12]; det = det ? 1 / det : 0;
      for (var i = 0; i < 16; i++) o[i] *= det; return o;
    },
  },
  sunDir: function (hour) {
    // a spring day in Cambridge, Mass. (42.37° N, equinox): azimuth from south, elevation
    var ha = (hour - 12.8) * 15 * Math.PI / 180, lat = 42.37 * Math.PI / 180, dec = 0.08;
    var el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha));
    var az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat));  // from south, west positive
    // x east, z south: a sun in the south shines from +z
    var x = -Math.sin(az) * Math.cos(el), z = Math.cos(az) * Math.cos(el), y = Math.sin(el);
    return [x, y, z];
  },
  view: function () {
    var c = this.cam, cv = this.ctx.canvas, w = cv.clientWidth || 900, h = cv.clientHeight || 600, M = this.M, eye, at;
    if (c.mode === 'walk') {
      var gy = (this.feet == null || this.anim ? this.walkGround(c.x, c.z) : this.feet) + EYE; this.eyeY = this.eyeY == null || Math.abs(this.eyeY - gy) > 3 || this.anim || !this.grounded ? gy : this.eyeY + (gy - this.eyeY) * 0.3;
      eye = [c.x, this.eyeY, c.z];
      // the walker's head: highest mid-stride, dipping at each footfall, swaying a little side to side
      var ga = this.gaitAmp || 0;
      if (ga > 0.002) {
        var sp = Math.PI * (this.stride || 0), A = (0.03 + 0.016 * Math.min(1, Math.max(0, ((this.gaitSpd || 0) - 3) / 5))) * ga;
        var bob = A * (Math.abs(Math.sin(sp)) - 0.64), sw = 0.016 * ga * Math.sin(sp);
        eye = [eye[0] + Math.cos(c.yaw) * sw, eye[1] + bob, eye[2] + Math.sin(c.yaw) * sw];
      }
      at = [eye[0] + Math.sin(c.yaw) * Math.cos(c.pitch), eye[1] + Math.sin(c.pitch), eye[2] - Math.cos(c.yaw) * Math.cos(c.pitch)];
    } else {
      at = [c.fx, c.fy, c.fz];
      eye = [at[0] - Math.sin(c.fyaw) * Math.cos(c.fpitch) * c.dist, at[1] + Math.sin(c.fpitch) * c.dist, at[2] + Math.cos(c.fyaw) * Math.cos(c.fpitch) * c.dist];
    }
    var fov = c.mode === 'walk' ? (w / h < 0.8 ? 1.15 : 1.0) : 0.72;
    var P = M.persp(fov, w / h, c.mode === 'walk' ? 0.25 : 2, 4000), V = M.look(eye, at, [0, 1, 0]);
    var pl = +(this.ctx.params || {}).padLeft || 0, pr = +(this.ctx.params || {}).padRight || 0; P[8] = -(pl - pr) / w;
    var VP = M.mul(P, V);
    return { VP: VP, P: P, V: V, eye: eye, w: w, h: h };
  },

  // ---- input -----------------------------------------------------------------------------
  input: function () {
    var self = this, cv = this.ctx.canvas, pts = {};
    cv.style.touchAction = 'none'; cv.tabIndex = 0;
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    try { self.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { self.reduceMotion = false; }
    // double-click (or double-tap) the street to stride there
    cv.addEventListener('dblclick', function (e) { if (self.cam.mode === 'walk') { e.preventDefault(); self.strideTo(e); } });
    cv.addEventListener('pointerdown', function (e) {
      cv.setPointerCapture(e.pointerId); pts[e.pointerId] = [e.clientX, e.clientY]; if (self.glide && self.glide.t > 0.15) self.glide = null;
      self.drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey, moved: 0 };
      cv.focus({ preventScroll: true });
    });
    cv.addEventListener('pointermove', function (e) {
      if (!self.drag || !pts[e.pointerId]) return;
      var ids = Object.keys(pts), dx = e.clientX - pts[e.pointerId][0], dy = e.clientY - pts[e.pointerId][1];
      pts[e.pointerId] = [e.clientX, e.clientY]; self.drag.moved += Math.abs(dx) + Math.abs(dy);
      var c = self.cam;
      if (ids.length >= 2) {   // two fingers: pinch zooms (fly) or walks (walk)
        var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (self.pinch) { var f = self.pinch / d; if (c.mode === 'fly') c.dist = Math.max(40, Math.min(1400, c.dist * f)); else self.step((d - self.pinch) * 0.08, 0); }
        self.pinch = d; return;
      }
      // the view follows the hand both ways: drag right to look right, drag up to look up (as fly mode does)
      if (c.mode === 'walk') { c.yaw += dx * 0.0042; c.pitch = Math.max(-1.2, Math.min(1.2, c.pitch - dy * 0.0035)); }
      // panning grabs the ground on both axes: drag left and the view goes right, drag down and it goes up (forward)
      else if (self.drag.pan || self.holdPan) { var k = c.dist * 0.0016; c.fx -= (Math.cos(c.fyaw) * dx - Math.sin(c.fyaw) * dy) * k; c.fz -= (Math.sin(c.fyaw) * dx + Math.cos(c.fyaw) * dy) * k; c.fx = Math.max(-HALF, Math.min(HALF, c.fx)); c.fz = Math.max(-HALF, Math.min(HALF, c.fz)); }
      else { c.fyaw += dx * 0.005; c.fpitch = Math.max(0.12, Math.min(1.45, c.fpitch + dy * 0.004)); }
      self.ctx.emit('moved', {});
    });
    var up = function (e) {
      delete pts[e.pointerId]; self.pinch = null;
      if (self.drag && self.drag.moved < 6 && e.type === 'pointerup') self.click(e);
      if (!Object.keys(pts).length) self.drag = null;
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', function (e) {
      if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault();
      var c = self.cam; if (c.mode === 'fly') c.dist = Math.max(40, Math.min(1400, c.dist * Math.exp(e.deltaY * 0.004))); else self.step(-e.deltaY * 0.05, 0);
    }, { passive: false });
    window.addEventListener('keydown', function (e) { var k = e.key.toLowerCase(); self.held[k] = true; if (k === ' ' && !e.repeat) self.taps = (self.taps || 0) + 1; if (k === ' ') self.holdPan = true; if (/^arrow/.test(k) || k === ' ') e.preventDefault(); });
    window.addEventListener('keyup', function (e) { var k = e.key.toLowerCase(); delete self.held[k]; if (k === ' ') self.holdPan = false; });
    window.addEventListener('blur', function () { self.held = {}; });
  },
  // a stride to where a double-click lands: along open ground, stopping short of the first wall
  strideTo: function (e) {
    var r = this.ctx.canvas.getBoundingClientRect(), V = this.view(), c = this.cam, f = this.feet;
    var inv = this.M.inv(V.VP), nx = (e.clientX - r.left) / V.w * 2 - 1, ny = 1 - (e.clientY - r.top) / V.h * 2;
    var p0 = this.unproj(inv, nx, ny, -1), p1 = this.unproj(inv, nx, ny, 1), d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], L = Math.hypot(d[0], d[1], d[2]);
    d = [d[0] / L, d[1] / L, d[2] / L];
    var hit = null, last = [c.x, c.z];
    for (var t = 0.5; t < 320; t += 0.25) {
      var px = V.eye[0] + d[0] * t, py = V.eye[1] + d[1] * t, pz = V.eye[2] + d[2] * t;
      if (Math.abs(px) > HALF - 2 || Math.abs(pz) > HALF - 2) { hit = last; break; }
      if (this.blocked(px, pz, f)) { hit = last; break; }
      if (py <= this.groundAt(px, pz) + 0.05) { hit = [px, pz]; break; }
      last = [px, pz];
    }
    if (!hit) hit = last;
    var dx = hit[0] - c.x, dz = hit[1] - c.z, dist = Math.min(250, Math.hypot(dx, dz));
    if (dist < 1.2) return;
    var ux = dx / Math.hypot(dx, dz), uz = dz / Math.hypot(dx, dz), go = 0;
    for (var s = 0.25; s <= dist; s += 0.25) { if (this.blocked(c.x + ux * s, c.z + uz * s, f)) break; go = s; }
    go = Math.max(0, go - 0.6);
    if (go < 1) return;
    var head = Math.atan2(ux, -uz), dy = ((head - c.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.glide = { x0: c.x, z0: c.z, ux: ux, uz: uz, dist: go, t: 0, dur: Math.min(4, Math.max(0.6, 0.35 + go / 17)), yaw0: c.yaw, dyaw: Math.abs(dy) > 0.12 ? dy : 0 };
    this.vf = this.vs = 0; this.yv = 0;
  },
  glideStep: function (dt) {
    var g = this.glide, c = this.cam; g.t += dt;
    var k = Math.min(1, g.t / g.dur), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    var nx = g.x0 + g.ux * g.dist * e, nz = g.z0 + g.uz * g.dist * e;
    if (this.blocked(nx, nz, this.feet)) { this.glide = null; return; }
    c.x = nx; c.z = nz;
    if (g.dyaw) { var ky = Math.min(1, k / 0.35); c.yaw = g.yaw0 + g.dyaw * (ky * ky * (3 - 2 * ky)); }
    if (k >= 1) this.glide = null;
  },
  step: function (fwd, side) {
    var c = this.cam, nx = c.x + Math.sin(c.yaw) * fwd + Math.cos(c.yaw) * side, nz = c.z - Math.cos(c.yaw) * fwd + Math.sin(c.yaw) * side;
    // slide along walls: try the full step, then each axis
    var f = this.feet;
    if (!this.blocked(nx, nz, f)) { c.x = nx; c.z = nz; }
    else if (!this.blocked(nx, c.z, f)) c.x = nx;
    else if (!this.blocked(c.x, nz, f)) c.z = nz;
  },
  click: function (e) {
    var r = this.ctx.canvas.getBoundingClientRect(), V = this.view(), x = e.clientX - r.left, y = e.clientY - r.top;
    // march a ray from the eye until it is inside a building's footprint and below its top
    var inv = this.M.inv(V.VP), nx = x / V.w * 2 - 1, ny = 1 - y / V.h * 2;
    var p0 = this.unproj(inv, nx, ny, -1), p1 = this.unproj(inv, nx, ny, 1), d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], L = Math.hypot(d[0], d[1], d[2]);
    d = [d[0] / L, d[1] / L, d[2] / L];
    var best = null;
    for (var t = 1; t < 2500; t += 0.75) {
      var px = V.eye[0] + d[0] * t, py = V.eye[1] + d[1] * t, pz = V.eye[2] + d[2] * t;
      if (Math.abs(px) > HALF || Math.abs(pz) > HALF) { if (t > 50) break; else continue; }
      if (py < this.groundAt(px, pz) - 0.5) break;
      if (this.occ[Math.floor(pz + HALF) * SIZE + Math.floor(px + HALF)]) {
        // the nearest building whose box holds the point and stands that high
        var self = this, bb = null, bd = 1e9;
        this.buildings.forEach(function (b, i) { var dd = Math.hypot(b.cx - px, b.cz - pz); if (dd < bd && dd < 60 && py <= b.top + 1.5 && (b.year <= self.yearNow || !b.year)) { bd = dd; bb = i; } });
        if (bb != null) { best = bb; break; }
      }
    }
    this.pickIndex = best == null ? -1 : best;
    var b = best == null ? null : this.buildings[best];
    this.ctx.emit('building', b ? { id: b.id, year: b.year, floors: b.floors, top: Math.round((b.top - b.ground) * 10) / 10 } : null);
  },
  unproj: function (inv, x, y, z) { var v = [x, y, z, 1], o = [0, 0, 0, 0]; for (var i = 0; i < 4; i++) o[i] = inv[i] * v[0] + inv[4 + i] * v[1] + inv[8 + i] * v[2] + inv[12 + i] * v[3]; return [o[0] / o[3], o[1] / o[3], o[2] / o[3]]; },

  // ---- frame --------------------------------------------------------------------------------
  frame: function (now) {
    var ctx = this.ctx, gl = this.gl, P = ctx.params || {}, c = this.cam, self = this;
    var dt = this.lastT == null ? 0 : Math.min(0.1, (now - this.lastT) / 1000); this.lastT = now;
    if (!this.sentReady && this.photoReady) { this.sentReady = true; ctx.emit('ready', this.summary); }
    // places
    if (P.goto && P.goto !== this.lastGoto) {
      var first = this.lastGoto == null; this.lastGoto = P.goto;
      var g = String(P.goto).split(':')[0].split(',');
      if (g.length >= 3) this.flyTo(+g[0], +g[1], +g[2], g[3] || c.mode, first ? 0 : 1, +g[4] || 0, g[5] != null ? +g[5] : null);
    }
    if (this.lastGoto == null) this.lastGoto = P.goto || '';
    var mode = P.mode === 'walk' ? 'walk' : 'fly';
    if (mode !== this.modeParam) { if (this.modeParam != null && mode !== c.mode) this.switchMode(mode); else if (this.modeParam == null) c.mode = mode; this.modeParam = mode; }
    this.yearNow = +P.year || 2026;
    // movement: keys (this frame's or the page's), the page's pad
    var keys = {}; for (var k in this.held) keys[k] = 1; String(P.keys || '').split(',').forEach(function (q) { if (q) keys[q] = 1; });
    var st = String(P.stick || '0,0').split(','), sf = +st[0] || 0, sturn = +st[1] || 0;
    var fwd = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0) + sf, side = (keys.d ? 1 : 0) - (keys.a ? 1 : 0);
    var turn = (keys.arrowright || keys.e ? 1 : 0) - (keys.arrowleft || keys.q ? 1 : 0) + sturn;
    var space = !!(keys[' '] || keys.space), nt = (this.taps || 0) + (+P.jump || 0), taps = nt - (this.tapsSeen == null ? nt : this.tapsSeen); this.tapsSeen = nt;
    var run = this.flying ? 3 : keys.shift ? 2.2 : 1;
    if (c.mode === 'walk') {
      // eased: a tapped arrow nudges the view, a held one sweeps round
      var ek = function (tau) { return 1 - Math.exp(-dt / tau); };
      this.yv = (this.yv || 0) + (turn * 1.7 - (this.yv || 0)) * ek(turn ? 0.18 : 0.08);
      if (!turn && Math.abs(this.yv) < 0.002) this.yv = 0;
      c.yaw += this.yv * dt;
      var tap = false; for (var ti = 0; ti < taps; ti++) { if (now - (this.lastTap || -1e9) < 350) { this.flying = !this.flying; this.vy = 0; this.lastTap = -1e9; tap = false; } else { this.lastTap = now; tap = true; } }
      if (this.lastXZ && Math.hypot(c.x - this.lastXZ[0], c.z - this.lastXZ[1]) > 6) this.feet = null;
      if (this.feet == null || this.anim) { this.feet = this.walkGround(c.x, c.z); this.vy = 0; if (this.anim) this.flying = false; }
      // the pace: a walk that strides out while the key is held, Shift to jog, a cruise when flying; eased in and out
      var moving = !!(fwd || side); if (moving || this.anim) this.glide = null;
      this.hold = moving ? (this.hold || 0) + dt : 0;
      var ramp = Math.min(1, Math.max(0, (this.hold - 0.4) / 1.6)); ramp = ramp * ramp * (3 - 2 * ramp);
      var pace = this.flying ? 13 : keys.shift ? 18 : 5.2 + 4.8 * ramp, nrm = Math.max(1, Math.hypot(fwd, side));
      var ka = ek(moving ? 0.22 : 0.12);
      this.vf = (this.vf || 0) + (fwd / nrm * pace - (this.vf || 0)) * ka; this.vs = (this.vs || 0) + (side / nrm * pace * 0.8 - (this.vs || 0)) * ka;
      if (!moving && Math.abs(this.vf) < 0.04 && Math.abs(this.vs) < 0.04) this.vf = this.vs = 0;
      if (this.anim) this.vf = this.vs = 0;
      var bx = c.x, bz = c.z;
      if (this.glide) this.glideStep(dt);
      else if (this.vf || this.vs) { this.step(this.vf * dt, this.vs * dt); if (Math.hypot(c.x - bx, c.z - bz) < Math.hypot(this.vf, this.vs) * dt * 0.3) { this.vf *= 0.6; this.vs *= 0.6; } }
      // the gait: steps counted by the ground covered, a bob and sway that fade in with speed
      var spd = dt > 0 && !this.anim ? Math.hypot(c.x - bx, c.z - bz) / dt : 0;
      var gon = String(P.gait) === 'on' && !this.flying && !this.anim && !this.reduceMotion;  // the head bob is off unless the page asks for it
      this.gaitAmp = (this.gaitAmp || 0) + ((gon ? Math.min(1, spd / 2.2) : 0) - (this.gaitAmp || 0)) * ek(0.15);
      this.gaitSpd = spd; this.stride = (this.stride || 0) + spd * dt / (0.74 + Math.min(0.5, spd * 0.06));
      var sup = this.support(c.x, c.z, this.feet);
      if (this.flying) {
        this.feet = Math.min(sup + 320, this.feet + ((space ? 1 : 0) - (keys.shift ? 1 : 0)) * 10 * dt);
        if (this.feet <= sup) { this.feet = sup; if (keys.shift) this.flying = false; }
        this.grounded = false;
      } else {
        if (tap && this.grounded) this.vy = 6.3;
        this.vy -= 22 * dt; this.feet += this.vy * dt;
        if (this.feet <= sup) { this.feet = sup; this.vy = 0; }
        this.grounded = this.feet <= sup + 0.02;
      }
      this.lastXZ = [c.x, c.z];
    } else {
      // flying, right turns the city clockwise under you (the camera circles the other way); walking, right turns your head right
      c.fyaw -= turn * 1.2 * dt;
      var sp = c.dist * 0.9 * dt;
      c.fx += (Math.sin(c.fyaw) * fwd + Math.cos(c.fyaw) * side) * sp; c.fz += (-Math.cos(c.fyaw) * fwd + Math.sin(c.fyaw) * side) * sp;
      c.fx = Math.max(-HALF, Math.min(HALF, c.fx)); c.fz = Math.max(-HALF, Math.min(HALF, c.fz));
    }
    this.tween(now);
    if (now - (this.lastPose || 0) > 250) {
      this.lastPose = now;
      var px = c.mode === 'walk' ? c.x : c.fx, pz = c.mode === 'walk' ? c.z : c.fz;
      ctx.emit('pose', { x: Math.round(px), z: Math.round(pz), yaw: Math.round((c.mode === 'walk' ? c.yaw : c.fyaw) * 100) / 100, mode: c.mode });
    }

    var sun = this.sunDir(+P.sun || 15), sunUp = Math.max(0, Math.min(1, sun[1] * 6));
    var V = this.view(), M = this.M;
    // shadow map, redrawn when the sun or the year changes
    var skey = sun.join(',') + '|' + this.yearNow;
    var L = Math.max(0.05, sun[1]);
    var seye = [sun[0] * 900, Math.max(80, sun[1] * 900), sun[2] * 900], SV = M.look(seye, [0, 0, 0], Math.abs(sun[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0]);
    var SVP = M.mul(M.ortho(-420, 420, -420, 420, 300, 1700), SV);
    if (skey !== this.shadowKey) {
      this.shadowKey = skey;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sFbo); gl.viewport(0, 0, this.sSize, this.sSize);
      gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.useProgram(this.pS); gl.uniformMatrix4fv(gl.getUniformLocation(this.pS, 'u_svp'), false, SVP); gl.uniform1f(gl.getUniformLocation(this.pS, 'u_year'), this.yearNow); gl.uniform1f(gl.getUniformLocation(this.pS, 'u_yk'), 1);
      gl.bindVertexArray(this.bmesh.vao); gl.drawArrays(gl.TRIANGLES, 0, this.bmesh.count);
      gl.useProgram(this.pTS); gl.uniformMatrix4fv(gl.getUniformLocation(this.pTS, 'u_svp'), false, SVP); gl.uniform1f(gl.getUniformLocation(this.pTS, 'u_year'), this.yearNow); gl.uniform1f(gl.getUniformLocation(this.pTS, 'u_wind'), 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.leafTex); gl.uniform1i(gl.getUniformLocation(this.pTS, 'u_leaf'), 0);
      gl.bindVertexArray(this.treeMesh.vao); gl.drawArrays(gl.TRIANGLES, 0, this.treeMesh.count);
      gl.useProgram(this.pS); gl.uniform1f(gl.getUniformLocation(this.pS, 'u_yk'), 2);
      gl.bindVertexArray(this.propMesh.vao); gl.drawArrays(gl.TRIANGLES, 0, this.propMesh.count);
      gl.uniform1f(gl.getUniformLocation(this.pS, 'u_yk'), 0);
      gl.bindVertexArray(this.deckMesh.vao); gl.drawArrays(gl.TRIANGLES, 0, this.deckMesh.count);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    // day, dusk and night: the sky, the haze and the ambient light follow the sun down
    var day = Math.max(0, Math.min(1, (sun[1] + 0.06) / 0.3)), dusk = Math.max(0, 1 - Math.abs(sun[1] - 0.02) / 0.14);
    // the 24 lamps nearest where the eye looks, refreshed now and then
    if (!this.lampU) this.lampU = new Float32Array(48);
    if (day < 0.97 && this.lamps && (!this.lampT || now - this.lampT > 300)) {
      this.lampT = now; var fx = c.mode === 'walk' ? c.x + Math.sin(c.yaw) * 10 : c.fx, fz = c.mode === 'walk' ? c.z - Math.cos(c.yaw) * 10 : c.fz;
      var near = this.lamps.map(function (l) { return [(l[0] - fx) * (l[0] - fx) + (l[2] - fz) * (l[2] - fz), l]; }).sort(function (a, b) { return a[0] - b[0]; }).slice(0, 12);
      near.forEach(function (e, i) { self.lampU.set([e[1][0], e[1][1], e[1][2], 1], i * 4); }); this.lampN = near.length;
    }
    var mixc = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
    var sky = mixc(mixc([0.025, 0.035, 0.08], [0.38, 0.55, 0.78], day), [0.55, 0.42, 0.45], dusk * 0.55);
    var haze = mixc(mixc([0.05, 0.06, 0.1], [0.74, 0.80, 0.86], day), [0.92, 0.62, 0.45], dusk * 0.6);
    ctx.clear([haze[0], haze[1], haze[2], 1]);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    var common = function (p) {
      gl.useProgram(p);
      var cache = p.__u || (p.__u = {}), u = function (n) { return n in cache ? cache[n] : (cache[n] = gl.getUniformLocation(p, n)); };
      gl.uniformMatrix4fv(u('u_vp'), false, V.VP); gl.uniformMatrix4fv(u('u_svp'), false, SVP);
      gl.uniform3fv(u('u_sun'), sun); gl.uniform3fv(u('u_eye'), V.eye); gl.uniform3fv(u('u_sky'), sky); gl.uniform3fv(u('u_haze'), haze); gl.uniform1f(u('u_sunUp'), sunUp); gl.uniform1f(u('u_year'), self.yearNow); gl.uniform1f(u('u_day'), day); gl.uniform4fv(u('u_lamps[0]'), self.lampU); gl.uniform1i(u('u_nl'), self.lampN || 0);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, self.photo); gl.uniform1i(u('u_photo'), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, self.sTex); gl.uniform1i(u('u_shadow'), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D_ARRAY, self.matC); gl.uniform1i(u('u_mc'), 2);
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D_ARRAY, self.matN); gl.uniform1i(u('u_mn'), 3);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, self.aoTex); gl.uniform1i(u('u_ao'), 4);
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, self.roofTex); gl.uniform1i(u('u_roof'), 6);
      gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, self.gcTex); gl.uniform1i(u('u_gc'), 7); gl.activeTexture(gl.TEXTURE0);
      gl.uniform1f(u('u_mat'), self.matReady && String(P.dbg || '').indexOf('M') < 0 ? 1 : 0); gl.uniform1f(u('u_aces'), String(P.dbg || '').indexOf('A') < 0 ? 1 : 0);
      gl.activeTexture(gl.TEXTURE0);
      return u;
    };
    var D = String(P.dbg || ''), on = function (k) { return D.indexOf(k) < 0; }, F = this.frustum(V.VP, V.eye); this.drawn = 0;
    var ub = common(this.pB);
    gl.uniform1f(ub('u_year'), this.yearNow); gl.uniform1f(ub('u_ghost'), 0); gl.uniform1f(ub('u_tint'), +P.tint || 0); gl.uniform1f(ub('u_pick'), this.pickIndex == null ? -1 : this.pickIndex);
    if (on('b')) this.drawTiles(this.bmesh, F);
    if (on('t')) {
      gl.disable(gl.CULL_FACE);
      var twoPass = on('Z');
      [twoPass ? this.pTZ : null, twoPass ? this.pT : this.pTD].forEach(function (prog, pass) {
        if (!prog || (pass === 1 && !on('Y'))) return;
        var ut = common(prog); gl.uniform1f(ut('u_t'), now / 1000); gl.uniform1f(ut('u_year'), self.yearNow); gl.uniform1f(ut('u_wind'), P.wind == null ? 1 : +P.wind);
        gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, self.leafTex); gl.uniform1i(ut('u_leaf'), 5); gl.activeTexture(gl.TEXTURE0);
        if (pass === 0) gl.colorMask(false, false, false, false); else if (twoPass) { gl.depthMask(false); gl.depthFunc(gl.EQUAL); }
        self.drawTiles(self.treeMesh, F, 0, 60); self.drawTiles(self.treeFar, F, 60, 1e9);
        gl.colorMask(true, true, true, true); gl.depthMask(true); gl.depthFunc(gl.LEQUAL);
      });
    }
    if (on('p')) { common(this.pP); this.drawTiles(this.propMesh, F, 0, 160); }
    if (on('l') && this.life) {
      this.stepLife(dt);
      var ui = common(this.pI), L = this.life;
      ['bike', 'table', 'parasol'].forEach(function (k) { self.cullLife(L[k], F, k === 'bike' ? 40 : 70, k === 'bike' ? 160 : 230); });
      ['bike', 'table', 'parasol', 'walker', 'cyclist'].forEach(function (k) {
        // bikes and cyclists from 1900, café terraces under parasols from 1950
        if ((k === 'table' || k === 'parasol') ? self.yearNow < 1950 : (k !== 'walker' && self.yearNow < 1900)) return;
        gl.uniform1f(ui('u_anim'), k === 'walker' || k === 'cyclist' ? 1 : 0);
        if (L[k].n) { gl.bindVertexArray(L[k].vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, L[k].count, L[k].n); }
        if (L[k].nf) { gl.bindVertexArray(L[k].far.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, L[k].far.count, L[k].nf); }
      });
    }
    if (on('q')) { common(this.pQ); gl.bindVertexArray(this.quay.vao); gl.drawArrays(gl.TRIANGLES, 0, this.quay.count); gl.bindVertexArray(this.bridgeSides.vao); gl.drawArrays(gl.TRIANGLES, 0, this.bridgeSides.count); }
    if (on('w')) { var uw = common(this.pW); gl.uniform1f(uw('u_t'), now / 1000); gl.bindVertexArray(this.water.vao); gl.drawArrays(gl.TRIANGLES, 0, this.water.count); }
    if (on('g')) {
      var ug = common(this.pG);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.photo); gl.uniform1f(ug('u_span'), 700); gl.uniform1f(ug('u_kerb'), on('K') ? 1 : 0);
      this.drawTiles(this.ground, F);
      gl.bindVertexArray(this.deckMesh.vao); gl.drawArrays(gl.TRIANGLES, 0, this.deckMesh.count);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.outer); gl.uniform1f(ug('u_span'), 4000);
      gl.bindVertexArray(this.outerMesh.vao); gl.drawArrays(gl.TRIANGLES, 0, this.outerMesh.count);
    }
    if (on('l') && this.life) {
      var ub2 = common(this.pI); gl.uniform1f(ub2('u_anim'), 1); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      ['walker', 'cyclist'].forEach(function (k) { var L = self.life[k]; if (L.n && (k === 'walker' || self.yearNow >= 1900)) { gl.bindVertexArray(L.blob.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, L.n); } });
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    if (on('s')) {
      gl.useProgram(this.pSky); gl.depthMask(false);
      var sc = this.pSky.__u || (this.pSky.__u = {}), su = function (n) { return n in sc ? sc[n] : (sc[n] = gl.getUniformLocation(self.pSky, n)); };
      gl.uniformMatrix4fv(su('u_ivp'), false, M.inv(V.VP));
      gl.uniform3fv(su('u_sky'), sky); gl.uniform3fv(su('u_haze'), haze); gl.uniform3fv(su('u_sun'), sun); gl.uniform3fv(su('u_eye'), V.eye);
      gl.bindVertexArray(this.emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true);
    }
    gl.bindVertexArray(null);
    this.labels(V);
  },
  labels: function (V) {
    var items = [], P = this.ctx.params || {}, names = String(P.places || '');
    if (this.cam.mode === 'fly' && names) {
      var self = this;
      names.split(';').forEach(function (q) { var k = q.split('|'); if (k.length < 3) return; var x = +k[1], z = +k[2]; items.push({ p: [x, self.groundAt(x, z) + (+k[3] || 18), z], text: k[0], size: 12, color: '#ffffff' }); });
    }
    this.ctx.labels3d(items, V);
  },
  flyTo: function (x, z, yaw, mode, ms, dist, pitch) {
    var c = this.cam;
    if (mode === 'walk') {
      // the nearest open spot
      var best = [x, z]; if (this.blocked(x, z)) { for (var r = 1; r < 40; r++) { var hit = false; for (var a = 0; a < 16 && !hit; a++) { var px = x + Math.cos(a / 16 * 6.283) * r, pz = z + Math.sin(a / 16 * 6.283) * r; if (!this.blocked(px, pz)) { best = [px, pz]; hit = true; } } if (hit) break; } }
      // a jump from the map that lands facing a wall turns toward the longest open view, nearest the asked heading first
      var self = this, clear = function (yw) { for (var d = 1; d <= 40; d += 1) { var qx = best[0] + Math.sin(yw) * d, qz = best[1] - Math.cos(yw) * d; if (Math.abs(qx) > HALF - 3 || Math.abs(qz) > HALF - 3) return 41; if (self.blocked(qx, qz)) return d; } return 41; };
      if (ms && clear(yaw) < 8) { var by = yaw, bd = clear(yaw); for (var k = 1; k <= 12; k++) for (var sg = -1; sg <= 1; sg += 2) { var yw = yaw + sg * k * Math.PI / 12, d = clear(yw); if (d > bd + 2) { bd = d; by = yw; } } yaw = by; }
      this.anim = ms ? { t0: null, ms: 1600, from: { x: c.mode === 'walk' ? c.x : c.fx, z: c.mode === 'walk' ? c.z : c.fz, yaw: c.mode === 'walk' ? c.yaw : c.fyaw }, to: { x: best[0], z: best[1], yaw: yaw, pitch: pitch != null ? pitch : -0.02 }, mode: 'walk' } : null;
      c.mode = 'walk'; this.lastMode = 'walk';
      if (!ms) { c.x = best[0]; c.z = best[1]; c.yaw = yaw; c.pitch = pitch != null ? pitch : -0.02; }
      else { c.x = this.anim.from.x; c.z = this.anim.from.z; }
      this.ctx.emit('mode', { mode: 'walk' });
    } else {
      this.anim = ms ? { t0: null, ms: 1800, from: { x: c.fx, z: c.fz, yaw: c.fyaw, dist: c.dist }, to: { x: x, z: z, yaw: yaw, dist: dist || Math.min(c.dist, 320), pitch: pitch != null ? pitch : c.fpitch }, mode: 'fly' } : null;
      if (this.anim) this.anim.from.pitch = c.fpitch;
      c.mode = 'fly'; this.lastMode = 'fly';
      if (!ms) { c.fx = x; c.fz = z; c.fyaw = yaw; if (dist) c.dist = dist; if (pitch != null) c.fpitch = pitch; }
      this.ctx.emit('mode', { mode: 'fly' });
    }
  },
  tween: function (now) {
    var a = this.anim, c = this.cam; if (!a) return;
    if (a.t0 == null) a.t0 = now;
    var t = Math.min(1, (now - a.t0) / a.ms), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    var dy = ((a.to.yaw - a.from.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    if (a.mode === 'walk') { c.x = a.from.x + (a.to.x - a.from.x) * e; c.z = a.from.z + (a.to.z - a.from.z) * e; c.yaw = a.from.yaw + dy * e; c.pitch = a.to.pitch; }
    else { c.fx = a.from.x + (a.to.x - a.from.x) * e; c.fz = a.from.z + (a.to.z - a.from.z) * e; c.fyaw = a.from.yaw + dy * e; c.dist = a.from.dist + (a.to.dist - a.from.dist) * e; c.fpitch = a.from.pitch + (a.to.pitch - a.from.pitch) * e; }
    if (t >= 1) this.anim = null;
  },
  switchMode: function (mode) {
    var c = this.cam;
    if (mode === 'walk') { var x = c.fx, z = c.fz; this.flyTo(x, z, c.fyaw, 'walk', 0); }
    else { c.fx = c.x; c.fz = c.z; c.fyaw = c.yaw; c.dist = 220; c.fpitch = 0.55; c.mode = 'fly'; this.ctx.emit('mode', { mode: 'fly' }); }
  },
});
