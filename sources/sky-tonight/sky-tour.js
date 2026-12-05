// Your sky tonight: the real sky from wherever the reader is, on any night,
// with what their gear can show them — eyes, binoculars, a telescope or a
// smart telescope — and a tour of the best of it.
// Data: the view's rows are the stars to magnitude 6.5 (HYG v4.1);
// dataset:dso the deep-sky objects (OpenNGC); dataset:lines the constellation
// figures (d3-celestial). Planets, Sun and Moon are computed here (JPL's
// approximate Keplerian elements; checked against Horizons to a few arcminutes).

var T = vizkit.three, D = Math.PI / 180, R = 100;
var EPOCH = Date.UTC(2026, 0, 1);

// ---- Sun, Moon and planets -------------------------------------------------
var EL = {
  mercury: [0.38709927, 0.00000037, 0.20563593, 0.00001906, 7.00497902, -0.00594749, 252.25032350, 149472.67411175, 77.45779628, 0.16047689, 48.33076593, -0.12534081],
  venus: [0.72333566, 0.00000390, 0.00677672, -0.00004107, 3.39467605, -0.00078890, 181.97909950, 58517.81538729, 131.60246718, 0.00268329, 76.67984255, -0.27769418],
  earth: [1.00000261, 0.00000562, 0.01671123, -0.00004392, -0.00001531, -0.01294668, 100.46457166, 35999.37244981, 102.93768193, 0.32327364, 0, 0],
  mars: [1.52371034, 0.00001847, 0.09339410, 0.00007882, 1.84969142, -0.00813131, -4.55343205, 19140.30268499, -23.94362959, 0.44441088, 49.55953891, -0.29257343],
  jupiter: [5.20288700, -0.00011607, 0.04838624, -0.00013253, 1.30439695, -0.00183714, 34.39644051, 3034.74612775, 14.72847983, 0.21252668, 100.47390909, 0.20469106],
  saturn: [9.53667594, -0.00125060, 0.05386179, -0.00050991, 2.48599187, 0.00193609, 49.95424423, 1222.49362201, 92.59887831, -0.41897216, 113.66242448, -0.28867794],
  uranus: [19.18916464, -0.00196176, 0.04725744, -0.00004397, 0.77263783, -0.00242939, 313.23810451, 428.48202785, 170.95427630, 0.40805281, 74.01692503, 0.04240589],
  neptune: [30.06992276, 0.00026291, 0.00859048, 0.00005105, 1.77004347, 0.00035372, -55.12002969, 218.45945325, 44.96476227, -0.32241464, 131.78422574, -0.00508664],
};
var PLANETS = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
var PNAME = { mercury: 'Mercury', venus: 'Venus', mars: 'Mars', jupiter: 'Jupiter', saturn: 'Saturn', uranus: 'Uranus', neptune: 'Neptune', moon: 'the Moon' };
var PCOLOR = { mercury: '#d9cbb8', venus: '#fff6dc', mars: '#ff9a6b', jupiter: '#f4dcb4', saturn: '#f1d48f', uranus: '#a9e6ec', neptune: '#7fa8ff' };
var RADII_KM = { mercury: 2440, venus: 6052, mars: 3390, jupiter: 71492, saturn: 60268, uranus: 25559, neptune: 24764 };
function jdOf(ms) { return ms / 86400000 + 2440587.5; }
function helio(name, jd) {
  var e = EL[name], t = (jd - 2451545.0) / 36525;
  var a = e[0] + e[1] * t, ec = e[2] + e[3] * t, I = (e[4] + e[5] * t) * D, L = e[6] + e[7] * t, w = e[8] + e[9] * t, O = (e[10] + e[11] * t) * D;
  var Mr = (((L - w) % 360 + 540) % 360 - 180) * D, om = w * D - O, E = Mr + ec * Math.sin(Mr);
  for (var k = 0; k < 8; k++) E -= (E - ec * Math.sin(E) - Mr) / (1 - ec * Math.cos(E));
  var xp = a * (Math.cos(E) - ec), yp = a * Math.sqrt(1 - ec * ec) * Math.sin(E);
  var co = Math.cos(om), so = Math.sin(om), cO = Math.cos(O), sO = Math.sin(O), cI = Math.cos(I), sI = Math.sin(I);
  return [(co * cO - so * sO * cI) * xp + (-so * cO - co * sO * cI) * yp, (co * sO + so * cO * cI) * xp + (-so * sO + co * cO * cI) * yp, so * sI * xp + co * sI * yp];
}
var EPS = 23.43928 * D;
function eq(v) { return [v[0], v[1] * Math.cos(EPS) - v[2] * Math.sin(EPS), v[1] * Math.sin(EPS) + v[2] * Math.cos(EPS)]; }
function raDec(v) { var r = Math.hypot(v[0], v[1], v[2]); return { ra: (Math.atan2(v[1], v[0]) / D + 360) % 360, dec: Math.asin(v[2] / r) / D }; }
function planetMag(n, r, d, p) {
  var f = 5 * Math.log10(r * d);
  if (n === 'mercury') return -0.613 + f + 6.328e-2 * p - 1.6336e-3 * p * p + 3.3644e-5 * p * p * p - 3.4265e-7 * Math.pow(p, 4) + 1.6893e-9 * Math.pow(p, 5) - 3.0334e-12 * Math.pow(p, 6);
  if (n === 'venus') return p < 163.7 ? -4.384 + f - 1.044e-3 * p + 3.687e-4 * p * p - 2.814e-6 * p * p * p + 8.938e-9 * Math.pow(p, 4) : 236.05828 + f - 2.81914 * p + 8.39034e-3 * p * p;
  if (n === 'mars') return -1.601 + f + 2.267e-2 * p - 1.302e-4 * p * p;
  if (n === 'jupiter') return -9.395 + f + 3.7e-4 * p + 6.16e-4 * p * p;
  if (n === 'saturn') return -8.914 + f + 2.6e-2 * p;
  if (n === 'uranus') return -7.11 + f + 6.587e-3 * p + 1.045e-4 * p * p;
  return -7.0 + f;
}
function solarSystem(ms) {
  var jd = jdOf(ms), E = helio('earth', jd), E2 = E[0] * E[0] + E[1] * E[1] + E[2] * E[2], out = {};
  PLANETS.forEach(function (n) {
    var P = helio(n, jd), g = [P[0] - E[0], P[1] - E[1], P[2] - E[2]], d = Math.hypot(g[0], g[1], g[2]);
    P = helio(n, jd - d * 0.0057755183); g = [P[0] - E[0], P[1] - E[1], P[2] - E[2]]; d = Math.hypot(g[0], g[1], g[2]);
    var r = Math.hypot(P[0], P[1], P[2]), ph = Math.acos(Math.max(-1, Math.min(1, (r * r + d * d - E2) / (2 * r * d)))) / D, q = raDec(eq(g));
    var o = { id: n, ra: q.ra, dec: q.dec, dist: d, phase: ph, illum: (1 + Math.cos(ph * D)) / 2, mag: planetMag(n, r, d, ph), arcsec: 2 * Math.atan(RADII_KM[n] / (d * 149597870.7)) / D * 3600 };
    if (n === 'saturn') {
      var pr = 40.589 * D, pd = 83.537 * D, ra = q.ra * D, de = q.dec * D;
      o.ringTilt = Math.asin(-(Math.sin(pd) * Math.sin(de) + Math.cos(pd) * Math.cos(de) * Math.cos(pr - ra))) / D;
      o.mag += -1.825 * Math.abs(Math.sin(o.ringTilt * D));
    }
    out[n] = o;
  });
  var s = raDec(eq([-E[0], -E[1], -E[2]]));
  out.sun = { ra: s.ra, dec: s.dec };
  var dd = jd - 2451545.0, L = 218.316 + 13.176396 * dd, M = (134.963 + 13.064993 * dd) * D, F = (93.272 + 13.22935 * dd) * D;
  var Ms = (357.529 + 0.98560028 * dd) * D, Dm = (297.850 + 12.190749 * dd) * D;
  var lam = (L + 6.289 * Math.sin(M) + 1.274 * Math.sin(2 * Dm - M) + 0.658 * Math.sin(2 * Dm) + 0.214 * Math.sin(2 * M) - 0.186 * Math.sin(Ms) - 0.114 * Math.sin(2 * F)) * D;
  var bet = (5.128 * Math.sin(F) + 0.281 * Math.sin(M + F) + 0.278 * Math.sin(M - F) + 0.173 * Math.sin(2 * Dm - F)) * D;
  var mq = raDec(eq([Math.cos(bet) * Math.cos(lam), Math.cos(bet) * Math.sin(lam), Math.sin(bet)]));
  var sunL = (280.459 + 0.98564736 * dd + 1.915 * Math.sin(Ms) + 0.020 * Math.sin(2 * Ms)) * D, el = Math.acos(Math.cos(bet) * Math.cos(lam - sunL));
  out.moon = { id: 'moon', ra: mq.ra, dec: mq.dec, illum: (1 - Math.cos(el)) / 2, elong: el / D, waxing: Math.sin(lam - sunL) > 0, mag: -12.7 + 0.026 * (180 - el / D) + 4e-9 * Math.pow(180 - el / D, 4) };
  return out;
}
function moonName(m) {
  var i = m.illum;
  if (i < 0.03) return 'new Moon';
  if (i > 0.97) return 'full Moon';
  if (Math.abs(i - 0.5) < 0.06) return m.waxing ? 'first-quarter Moon' : 'last-quarter Moon';
  return (m.waxing ? 'waxing ' : 'waning ') + (i < 0.5 ? 'crescent' : 'gibbous');
}

// ---- What each kind of gear can see ----------------------------------------
var SKIES = {
  city: { lm: 4.0, sb: 18.0, night: [24, 28, 42], glow: [150, 110, 80], glowA: 0.85, land: '#100d0e' },
  suburb: { lm: 5.3, sb: 19.8, night: [13, 19, 33], glow: [120, 92, 70], glowA: 0.5, land: '#0b0a0c' },
  rural: { lm: 6.0, sb: 21.0, night: [7, 10, 20], glow: [70, 66, 80], glowA: 0.32, land: '#080709' },
  dark: { lm: 6.5, sb: 21.7, night: [3, 5, 11], glow: [40, 44, 70], glowA: 0.22, land: '#050508' },
};
var GEAR = {
  eye: { gain: 0, fov: 0, sbGain: 0.6, label: 'your eyes' },
  binoculars: { gain: 4.0, fov: 6.5, sbGain: 1.6, label: '10×50 binoculars' },
  telescope: { gain: 7.0, fov: 1.1, sbGain: 2.8, label: 'an 8-inch telescope' },
  smart: { gain: 0, fov: 1.3, fovH: 0.73, sbGain: 0, label: 'a smart telescope' },
};
var DIFFUSE = { galaxy: 1, nebula: 1, reflection: 1, remnant: 1, dark: 1 };
var FILTERED = { nebula: 1, remnant: 1, planetary: 1, dark: 1 };
function surface(o) {
  if (o.sb) return o.sb;
  return o.mag + 2.5 * Math.log10(Math.max(1, Math.PI / 4 * o.maj * o.min * 3600));
}
function spread(o) {
  var k = o.kind, big = o.maj;
  if (k === 'galaxy') return 0.6 + 0.5 * Math.max(0, surface(o) - 22.5);
  if (k === 'globular') return 0.6;
  if (k === 'cluster' || k === 'starcloud') return 0.2 + 0.15 * Math.log2(Math.max(1, big / 10));
  if (k === 'planetary') return big < 1.5 ? 0.3 : 1.0 + 0.3 * Math.log2(big / 1.5);
  if (k === 'reflection') return 1.6;
  if (k === 'remnant') return 2.2;
  if (k === 'nebula') return 0.3 + 0.15 * Math.log2(Math.max(1, big / 10));
  return 2;
}
function extinction(alt) { return alt > 0 ? 0.25 * (1 / Math.max(0.1, Math.sin((alt + 244 / (165 + 47 * Math.pow(alt, 1.1))) * D)) - 1) : 99; }
function skyLimit(sky, sunAlt, moonAlt, moonIllum) {
  var lm = SKIES[sky].lm;
  if (sunAlt > -18) lm = Math.min(lm, sunAlt > -6 ? 1 : 1 + (lm - 1) * (-6 - sunAlt) / 12);
  if (moonAlt > 0) lm -= moonIllum * Math.max(0, lm - 3.5) * 0.55 * Math.min(1, moonAlt / 20 + 0.3);
  return lm;
}
// How far inside what the gear can show this object is: ≥ 0 seen, ≥ 2 easy.
function margin(o, gear, lm, alt, sky) {
  var ext = extinction(alt), lost = SKIES[sky].lm - lm + (6.5 - SKIES[sky].lm);
  if (o.kind === 'dark') {
    if (gear === 'smart') return 1.5 - ext - Math.max(0, 3 - lm) * 0.5;
    if (gear === 'telescope') return lm >= 6.4 ? -0.3 - ext : -3;
    return -5;
  }
  var eff = o.mag + spread(o) + ext;
  if (gear === 'smart') {
    eff += FILTERED[o.kind] ? 0.15 * lost : DIFFUSE[o.kind] ? 0.5 * lost : 0.35 * lost;
    return 15.5 - eff;
  }
  if (DIFFUSE[o.kind]) eff += (o.kind === 'galaxy' ? 0.6 : 0.4) * lost;
  var m = lm + GEAR[gear].gain - eff;
  if (o.kind === 'nebula' || o.kind === 'remnant' || o.kind === 'reflection') {
    var skySB = SKIES[sky].sb - 1.2 * Math.max(0, SKIES[sky].lm - lm);
    m = Math.min(m, skySB + GEAR[gear].sbGain - (surface(o) - (o.core || 0.6) + ext));
  }
  return m;
}
// Planets and the Moon: points of light, easy while above the haze.
function bodyMargin(b, gear, lm, alt) {
  var lim = gear === 'smart' ? 13 : lm + GEAR[gear].gain;
  return lim - (b.mag + extinction(alt));
}

// ---- Meteor showers (IMO's working list; peak dates for 2026–2028) ---------
var SHOWERS = [
  { name: 'Quadrantid meteor shower', short: 'Quadrantids', ra: 230, dec: 49, zhr: 80, peak: [3, 4], from: -6, to: 9, b: 1.8 },
  { name: 'Lyrid meteor shower', short: 'Lyrids', ra: 272, dec: 33, zhr: 18, peak: [4, 22], from: -8, to: 8, b: 0.4 },
  { name: 'Eta Aquariid meteor shower', short: 'Eta Aquariids', ra: 338, dec: -1, zhr: 50, peak: [5, 6], from: -17, to: 22, b: 0.08 },
  { name: 'Perseid meteor shower', short: 'Perseids', ra: 48, dec: 58, zhr: 100, peak: [8, 12], from: -26, to: 12, b: 0.2 },
  { name: 'Orionid meteor shower', short: 'Orionids', ra: 95, dec: 16, zhr: 20, peak: [10, 21], from: -19, to: 17, b: 0.12 },
  { name: 'Leonid meteor shower', short: 'Leonids', ra: 152, dec: 22, zhr: 15, peak: [11, 17], from: -11, to: 13, b: 0.4 },
  { name: 'Geminid meteor shower', short: 'Geminids', ra: 112, dec: 32, zhr: 120, peak: [12, 14], from: -10, to: 3, b: 0.39, after: 0.81 },
];
function showerOn(ms) {
  var best = null;
  SHOWERS.forEach(function (s) {
    var y = new Date(ms).getUTCFullYear();
    [y - 1, y, y + 1].forEach(function (yy) {
      var days = (ms - Date.UTC(yy, s.peak[0] - 1, s.peak[1], 12)) / 864e5;
      if (days < s.from || days > s.to) return;
      var act = Math.pow(10, -(days < 0 ? s.b : (s.after || s.b)) * Math.abs(days));
      if (act >= 0.15 && (!best || s.zhr * act > best.zhr * best.act)) best = { s: s, act: act, days: days };
    });
  });
  return best && { id: 'shower', name: best.s.name, short: best.s.short, ra: best.s.ra, dec: best.s.dec, zhr: best.s.zhr, act: best.act, days: best.days };
}
function showerRate(sh, radAlt, lm) {
  if (!sh || radAlt <= 0) return 0;
  return sh.zhr * sh.act * Math.sin(radAlt * D) * Math.pow(2.4, lm - 6.5);
}

// ---- Sky geometry -----------------------------------------------------------
function lstDeg(ms, lon) { var d = ms / 86400000 + 2440587.5 - 2451545.0; return ((280.46061837 + 360.98564736629 * d + lon) % 360 + 360) % 360; }
function base(ra, dec) { var r = ra * D, d = dec * D; return [Math.cos(d) * Math.cos(r), -Math.cos(d) * Math.sin(r), Math.sin(d)]; }
function turn(lat, lst) {
  var p = lat * D, c = Math.cos(lst * D), s = Math.sin(lst * D), cp = Math.cos(p), sp = Math.sin(p);
  return [[-s, -c, 0], [cp * c, -cp * s, sp], [sp * c, -sp * s, -cp]];
}
function apply(M, v) { return [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]]; }
function mat4Of(M) { return [M[0][0], M[1][0], M[2][0], 0, M[0][1], M[1][1], M[2][1], 0, M[0][2], M[1][2], M[2][2], 0, 0, 0, 0, 1]; }
function altAzOf(w) { return [Math.asin(Math.max(-1, Math.min(1, w[1]))) / D, (Math.atan2(w[0], -w[2]) / D + 360) % 360]; }
function dirOf(alt, az) { var a = alt * D, z = az * D; return [Math.cos(a) * Math.sin(z), Math.sin(a), -Math.cos(a) * Math.cos(z)]; }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function norm(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
function sepDeg(a, b) { return Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) / D; }
// East and north at a point of the celestial sphere (in the base frame).
function tangents(b) {
  var e = norm(cross(b, [0, 0, 1]));
  if (!isFinite(e[0]) || Math.hypot(e[0], e[1], e[2]) < 0.5) e = [0, -1, 0];
  return { east: e, north: cross(e, b) };
}
function label12(hour) {
  var h = ((Math.floor(hour) % 24) + 24) % 24, m = Math.round((hour - Math.floor(hour)) * 60);
  if (m === 60) { h = (h + 1) % 24; m = 0; }
  return (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + ' ' + (h < 12 ? 'a.m.' : 'p.m.');
}
var COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
function compass(az) { return COMPASS[Math.round(az / 45) % 8]; }
function height(alt) { return alt < 12 ? 'low in the' : alt < 35 ? 'part way up in the' : alt < 65 ? 'high in the' : 'nearly overhead, toward the'; }
// Hand widths at arm's length: a fist is about 10°, a finger about 2°.
function hands(deg) {
  if (deg < 1.5) return 'a finger’s width';
  if (deg < 3.5) return 'two fingers’ widths';
  if (deg < 7) return 'half a fist';
  var f = Math.round(deg / 5) / 2;
  return (f === 1 ? 'a fist' : f + ' fists').replace('.5 fists', '½ fists').replace(/^1½/, 'one and a half');
}

var KIND = { star: 'star', galaxy: 'galaxy', globular: 'globular star cluster', cluster: 'open star cluster', starcloud: 'star cloud', nebula: 'nebula', reflection: 'reflection nebula', planetary: 'planetary nebula', remnant: 'supernova remnant', dark: 'dark nebula', planet: 'planet', moon: 'moon', shower: 'meteor shower' };
var OUTLINE = { galaxy: '#f2c27b', globular: '#ffe08a', cluster: '#9fd0ff', starcloud: '#9fd0ff', nebula: '#ff8fa3', reflection: '#9fb8ff', planetary: '#7fe0d0', remnant: '#d39bff', dark: '#c9b79c' };
// Stars worth a stop: [name in HYG, fame, distance (ly) or null, fact, best for].
var SHOWSTARS = [
  ['Sirius', 4, 8.6, 'The brightest star in the night sky, and one of the nearest: its light left it 8.6 years ago.', 'eye'],
  ['Betelgeuse', 4, null, 'A red supergiant: put in the Sun\u2019s place, it would reach out past Mars.', 'eye'],
  ['Rigel', 3, null, 'A blue supergiant, tens of thousands of times brighter than the Sun.', 'eye'],
  ['Polaris', 4, 430, 'The North Star. It barely moves all night, so it shows you which way is north.', 'eye'],
  ['Aldebaran', 3, 65, 'The orange eye of Taurus the bull, in front of the Hyades cluster but not part of it.', 'eye'],
  ['Capella', 3, 43, 'Looks like one yellow star; it is two giant stars orbiting each other, with a pair of red dwarfs further out.', 'eye'],
  ['Vega', 3, 25, 'A bright blue-white star, 25 light-years away, that will be the North Star in about 12,000 years.', 'eye'],
  ['Arcturus', 3, 37, 'The brightest star in the northern sky, an orange giant.', 'eye'],
  ['Antares', 3, 550, 'A red supergiant, the heart of the Scorpion; its name means "rival of Mars".', 'eye'],
  ['Canopus', 4, 310, 'The second-brightest star in the night sky.', 'eye'],
  ['Mizar', 4, 83, 'With faint Alcor beside it, an old test of good eyesight. A telescope splits Mizar itself into two.', 'binoculars'],
  ['Albireo', 4, 430, 'In a telescope, a gold star and a blue one side by side: one of the most beautiful sights in the sky.', 'telescope'],
];
var FAME_PLANET = { venus: 5, jupiter: 5, saturn: 5, mars: 4, mercury: 3, uranus: 2, neptune: 2 };

vizkit.define({
  maxDpr: 2,
  params: {
    lat: { min: -90, max: 90, step: 0.01, value: 40.71, label: 'Latitude of the watcher (degrees north)' },
    lon: { min: -180, max: 180, step: 0.01, value: -74.01, label: 'Longitude of the watcher (degrees east)' },
    tz: { min: -12, max: 14, step: 0.25, value: -5, label: "The watcher's UTC offset on that date (hours)" },
    day: { min: 0, max: 1460, step: 1, value: 338, label: 'The evening, as days since 1 January 2026 (338 = 5 December 2026)' },
    hour: { min: 16, max: 32, step: 0.25, value: 21, label: 'Local time that night (16 = 4 p.m., 24 = midnight, 32 = 8 a.m.)',
      play: { from: 16, to: 32, seconds: 48, autoplay: false, ease: 'linear' } },
    sky: { value: 'suburb', options: ['city', 'suburb', 'rural', 'dark'], label: 'How dark the sky is: city | suburb | rural (countryside) | dark (a dark-sky site)' },
    gear: { value: 'binoculars', options: ['eye', 'binoculars', 'telescope', 'smart'], label: 'What the watcher looks with: eye | binoculars (10×50) | telescope (8-inch) | smart (a stacking smart telescope)' },
    focus: { value: '', label: 'The object to turn to and frame (an id from the tour event; empty for none)' },
    figures: { value: true, label: 'Draw the constellation figures' },
  },
  events: {
    story: 'the night: {label, phase: day | twilight | dark, sunAlt, limit (faintest star now), night: {sunset, darkFrom, darkTo, sunrise} as {hour, label}, moon: {up, illum, name, alt}, place: {lat, lon}}, on each 5 minutes or any change',
    tour: 'the best things to see now with this gear: {gear, sky, label, phase, count (how many objects it can show above the horizon), stops: [{id, name, kind, kindLabel, ease, alt, az, where, mag}]}, when the gear, sky, place, date or half-hour changes',
    focus: 'the focused object, for the page’s card and eyepiece: {id, name, kind, kindLabel, alt, az, where, hop, up, margin, ease, mag, sizeArcmin, pa, ratio, distance, fact, fame, gear, fov, field: [[dx°, dy°, mag, colorIndex]], planet extras {illum, arcsec, ringTilt, phaseName, litAngle}, shower extras {perHour, rates}}',
    select: 'an object the reader clicked in the sky: {id}',
    view: 'which way the reader is looking: {facing (north, northeast, …), az, alt (degrees above the horizon at the middle of the view)}, when that changes',
  },

  init: function (ctx) {
    this.ctx = ctx;
    if (!ctx.gl) throw new Error('sky-tour needs WebGL2');
    var data = ctx.data, n = data.rows, off = new Float32Array(n * 3), sc = new Float32Array(n * 3), self = this;
    this.stars = [];
    this.guides = [];
    for (var i = 0; i < n; i++) {
      var s = { b: base(data.value('ra_deg', i), data.value('dec_deg', i)), mag: data.value('mag', i), ci: data.value('color_index', i), name: data.value('name', i) };
      off[i * 3] = s.b[0] * R; off[i * 3 + 1] = s.b[1] * R; off[i * 3 + 2] = s.b[2] * R;
      var size = 0.16 + 0.55 * Math.pow(10, -0.2 * (Math.max(-1.5, s.mag) + 1.5));
      sc[i * 3] = sc[i * 3 + 1] = sc[i * 3 + 2] = size;
      s.rgb = starColor(s.ci == null ? 0.6 : s.ci);
      this.stars.push(s);
      if (s.name && s.mag <= 3.2) this.guides.push(s);
    }
    this.showStars = [];
    SHOWSTARS.forEach(function (row) {
      var st = self.stars.filter(function (x) { return x.name === row[0]; })[0];
      if (st) self.showStars.push({ id: row[0], name: row[0], kind: 'star', b: st.b, mag: st.mag, fame: row[1], dist: row[2], fact: row[3], best: row[4], ci: st.ci });
    });
    this.col = new Uint8Array(n * 4);
    this.star = T.mesh.instanced(ctx, T.geometry.sphere(1, 6), { offset: off, scale: sc, color: this.col });
    // Deep-sky objects.
    var t = ctx.table('dataset:dso'), C = t.columns;
    this.dso = [];
    for (var j = 0; j < t.rows; j++) {
      var o = { id: C.id[j], name: C.name[j], kind: C.kind[j], ra: C.ra_deg[j], dec: C.dec_deg[j], mag: C.mag[j], maj: C.major_arcmin[j] || 1, min: C.minor_arcmin[j] || C.major_arcmin[j] || 1,
        pa: C.pa_deg[j] || 0, sb: C.surface_brightness[j], con: C.constellation[j], dist: C.distance_ly[j], fame: C.fame[j] || 2, fact: C.fact[j] || '', core: C.core_boost[j] };
      o.b = base(o.ra, o.dec);
      this.dso.push(o);
    }
    this.byId = {};
    this.dso.forEach(function (o) { self.byId[o.id] = o; });
    // Constellation figures, as arcs on the sphere.
    var L = ctx.table('dataset:lines'), LC = L.columns, segs = [];
    for (var k = 0; k < L.rows; k++) {
      var a = base(LC.ra1[k], LC.dec1[k]), b = base(LC.ra2[k], LC.dec2[k]), ang = sepDeg(a, b), steps = Math.max(1, Math.ceil(ang / 3)), prev = a;
      for (var q = 1; q <= steps; q++) {
        var f = q / steps, s0 = Math.sin((1 - f) * ang * D) / Math.sin(ang * D || 1), s1 = Math.sin(f * ang * D) / Math.sin(ang * D || 1);
        var p = ang < 1e-6 ? b : [a[0] * s0 + b[0] * s1, a[1] * s0 + b[1] * s1, a[2] * s0 + b[2] * s1];
        segs.push(prev[0] * R * 0.996, prev[1] * R * 0.996, prev[2] * R * 0.996, p[0] * R * 0.996, p[1] * R * 0.996, p[2] * R * 0.996);
        prev = p;
      }
    }
    this.figures = T.lines(ctx);
    this.figures.set(segs);
    this.outlines = {};
    Object.keys(OUTLINE).forEach(function (k) { self.outlines[k] = T.lines(ctx); });
    this.focusRing = T.lines(ctx);
    this.fovRing = T.lines(ctx);
    this.hop = T.lines(ctx);
    this.ball = T.mesh.single(ctx, T.geometry.sphere(1, 24));
    this.ground = T.mesh.single(ctx, T.geometry.disc(400, -0.6, 64));
    var hill = [], hz = function (az) { var a = az * D; return 1.3 + 0.6 * Math.sin(a * 3 + 1) * Math.sin(a * 2.2) + 0.4 * Math.sin(a * 7 + 2) + 0.2 * Math.sin(a * 13); };
    for (var z = 0; z < 360; z += 2) {
      var p0 = dirOf(0, z), p1 = dirOf(0, z + 2), h0 = R * Math.tan(hz(z) * D), h1 = R * Math.tan(hz(z + 2) * D), qq = 0.98 * R;
      var A = [p0[0] * qq, -1, p0[2] * qq], B = [p1[0] * qq, -1, p1[2] * qq], Cc = [p1[0] * qq, h1, p1[2] * qq], E2 = [p0[0] * qq, h0, p0[2] * qq];
      [A, B, Cc, A, Cc, E2].forEach(function (v) { hill.push(v[0], v[1], v[2], 0, 1, 0); });
    }
    this.hills = T.mesh.single(ctx, hill);
    this.bands = [];
    for (var bb = 0; bb < 26; bb++) {
      var a0 = bb * 0.9 * D, a1 = (bb + 1) * 0.9 * D;
      this.bands.push(T.mesh.single(ctx, T.geometry.frustum(R * Math.sin(a0), R * Math.cos(a0), R * Math.sin(a1), R * Math.cos(a1), { seg: 72 })));
    }
    this.MAX = 240;
    this.streak = T.mesh.instanced(ctx, T.geometry.frustum(0, 0, 1, 1, { seg: 6 }), {
      offset: new Float32Array(this.MAX * 3), scale: new Float32Array(this.MAX * 3), color: new Uint8Array(this.MAX * 4), up: new Float32Array(this.MAX * 3),
    });
    this.meteors = [];
    this.labels = T.labelLayer(ctx);
    this.view = { yaw: 135 * D, pitch: 35 * D, fov: 70 };
    this.controls(ctx);
  },

  controls: function (ctx) {
    var self = this, cv = ctx.canvas, drag = null;
    cv.style.cursor = 'grab'; cv.style.touchAction = 'pan-y';
    cv.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; });
    cv.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var k = self.view.fov * D / (cv.clientHeight || 500);
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 4) { self.goal = null; self.userAt = performance.now(); }
      self.view.yaw -= (e.clientX - drag.x) * k;
      self.view.pitch = Math.max(-5 * D, Math.min(89 * D, self.view.pitch + (e.clientY - drag.y) * k));
      drag.x = e.clientX; drag.y = e.clientY;
    });
    cv.addEventListener('pointerup', function (e) {
      var click = drag && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5;
      drag = null; cv.style.cursor = 'grab';
      if (click) {
        var r = cv.getBoundingClientRect(), hit = self.pick(e.clientX - r.left, e.clientY - r.top);
        if (hit) ctx.emit('select', { id: hit });
      }
    });
    cv.addEventListener('pointercancel', function () { drag = null; cv.style.cursor = 'grab'; });
    cv.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      self.view.fov = Math.max(15, Math.min(110, self.view.fov * Math.exp(e.deltaY * 0.002)));
      self.userAt = performance.now();
    }, { passive: false });
  },

  // The things on screen the reader can click: tour stops, planets, the Moon, outlined objects.
  pick: function (x, y) {
    var best = null, bd = 22, cam = this.cam, w = this.ctx.width, h = this.ctx.height, now = this.now;
    if (!cam || !now) return null;
    var test = function (id, b) {
      var wv = apply(now.M, b);
      if (wv[1] < 0) return;
      var q = T.mat4.project(cam.VP, [wv[0] * R, wv[1] * R, wv[2] * R], w, h);
      if (!q) return;
      var d = Math.hypot(q[0] - x, q[1] - y);
      if (d < bd) { bd = d; best = id; }
    };
    (this.visible || []).forEach(function (o) { test(o.id, o.b); });
    this.bodies.forEach(function (b) { test(b.id, b.b); });
    if (this.shower) test('shower', this.shower.b);
    return best;
  },

  // The sky at this instant. Planets are recomputed each minute of sky time.
  sky: function (P) {
    var lat = +P.lat, lon = +P.lon, tz = +P.tz, day = Math.round(+P.day), hour = +P.hour, kind = SKIES[P.sky] ? P.sky : 'suburb', gear = GEAR[P.gear] ? P.gear : 'binoculars';
    var ms = EPOCH + day * 864e5 + (hour - tz) * 3600e3, lst = lstDeg(ms, lon), M = turn(lat, lst);
    if (!this.ss || Math.abs(ms - this.ssAt) > 60e3) { this.ss = solarSystem(ms); this.ssAt = ms; }
    var ss = this.ss, sunAA = altAzOf(apply(M, base(ss.sun.ra, ss.sun.dec))), moonAA = altAzOf(apply(M, base(ss.moon.ra, ss.moon.dec)));
    var lm = skyLimit(kind, sunAA[0], moonAA[0], ss.moon.illum);
    return { lat: lat, lon: lon, tz: tz, day: day, hour: hour, kind: kind, S: SKIES[kind], gear: gear, ms: ms, M: M, ss: ss, sunAA: sunAA, moonAA: moonAA, lm: lm };
  },

  // The night's sunset, darkness and sunrise for this place and date.
  night: function (now) {
    var key = [now.lat, now.lon, now.tz, now.day].join();
    if (this.nightKey === key) return this.nightVal;
    var out = {}, prev = null;
    for (var h = 12; h <= 36; h += 0.05) {
      var ms = EPOCH + now.day * 864e5 + (h - now.tz) * 3600e3, sun = solarSystem(ms).sun;
      var alt = altAzOf(apply(turn(now.lat, lstDeg(ms, now.lon)), base(sun.ra, sun.dec)))[0];
      if (prev != null) {
        if (prev > -0.83 && alt <= -0.83 && out.sunset == null) out.sunset = h;
        if (prev > -18 && alt <= -18 && out.darkFrom == null) out.darkFrom = h;
        if (prev <= -18 && alt > -18 && out.darkFrom != null && out.darkTo == null) out.darkTo = h;
        if (prev <= -0.83 && alt > -0.83 && out.sunset != null && out.sunrise == null) out.sunrise = h;
      }
      prev = alt;
    }
    var lab = function (h) { return h == null ? null : { hour: Math.round(h * 100) / 100, label: label12(Math.round(h * 12) / 12) }; };
    this.nightKey = key;
    this.nightVal = { sunset: lab(out.sunset), darkFrom: lab(out.darkFrom), darkTo: lab(out.darkTo), sunrise: lab(out.sunrise) };
    return this.nightVal;
  },

  // Star brightness for the sky now, and the set of objects the gear can show.
  fade: function (now) {
    var col = this.col, M1 = now.M[1], lm = now.lm, seen = 0;
    this.stars.forEach(function (s, i) {
      var y = M1[0] * s.b[0] + M1[1] * s.b[1] + M1[2] * s.b[2], alt = Math.asin(Math.max(-1, Math.min(1, y))) / D;
      var m = s.mag + extinction(Math.max(0.5, alt));
      var f = alt < 0 ? 0 : Math.max(0, Math.min(1, (lm - m) / 0.7 + 0.35));
      if (f > 0.05) seen++;
      col[i * 4] = s.rgb[0]; col[i * 4 + 1] = s.rgb[1]; col[i * 4 + 2] = s.rgb[2]; col[i * 4 + 3] = Math.round(255 * f);
    });
    this.star.set('color', col);
    var gear = now.gear, kind = now.kind, vis = [];
    this.dso.forEach(function (o) {
      var alt = altAzOf(apply(now.M, o.b))[0];
      o.alt = alt;
      o.margin = margin(o, gear, lm, Math.max(alt, 1), kind);
      if (o.margin >= 0 && alt > -5) vis.push(o);
    });
    var sig = vis.map(function (o) { return o.id; }).join();
    if (sig !== this.visSig) { this.visSig = sig; this.visible = vis; this.drawOutlines(vis); }
    return seen;
  },

  drawOutlines: function (vis) {
    var by = {};
    Object.keys(OUTLINE).forEach(function (k) { by[k] = []; });
    vis.forEach(function (o) {
      var t = tangents(o.b), pa = o.pa * D, u = [], v = [], a = Math.max(0.35, o.maj / 120), bmin = Math.max(0.35, o.min / 120);
      if (o.kind === 'cluster' || o.kind === 'globular' || o.kind === 'planetary') bmin = a = Math.max(0.35, o.maj / 120);
      for (var k = 0; k < 3; k++) { u.push(t.north[k] * Math.cos(pa) + t.east[k] * Math.sin(pa)); v.push(-t.north[k] * Math.sin(pa) + t.east[k] * Math.cos(pa)); }
      var pts = [], N = 40;
      for (var i = 0; i <= N; i++) {
        var th = i / N * Math.PI * 2, da = a * Math.cos(th) * D, db = bmin * Math.sin(th) * D;
        var p = norm([o.b[0] + u[0] * da + v[0] * db, o.b[1] + u[1] * da + v[1] * db, o.b[2] + u[2] * da + v[2] * db]);
        pts.push([p[0] * R * 0.995, p[1] * R * 0.995, p[2] * R * 0.995]);
      }
      var out = by[o.kind] || by.nebula, dashed = o.kind === 'cluster' || o.kind === 'starcloud';
      for (var j = 0; j < N; j++) {
        if (dashed && j % 2) continue;
        out.push(pts[j][0], pts[j][1], pts[j][2], pts[j + 1][0], pts[j + 1][1], pts[j + 1][2]);
      }
    });
    var self = this;
    Object.keys(by).forEach(function (k) { self.outlines[k].set(by[k].length ? by[k] : [0, 0, 0, 0, 0, 0]); self.outlines[k].n = by[k].length; });
  },

  // Bodies of the solar system in the sky now, with their margins.
  solar: function (now) {
    var ss = now.ss, out = [];
    PLANETS.concat(['moon']).forEach(function (id) {
      var p = ss[id], b = base(p.ra, p.dec), aa = altAzOf(apply(now.M, b));
      out.push({ id: id, name: id === 'moon' ? 'The Moon' : PNAME[id], kind: id === 'moon' ? 'moon' : 'planet', b: b, alt: aa[0], az: aa[1], p: p, mag: p.mag,
        margin: bodyMargin(p, now.gear, now.lm, Math.max(1, aa[0])), fame: id === 'moon' ? (now.gear === 'eye' ? 3 : 5) : FAME_PLANET[id] });
    });
    return out;
  },

  // Directions from the nearest bright named star, in hand widths at arm's length.
  hopTo: function (now, b) {
    var target = apply(now.M, b), taa = altAzOf(target), best = null, bs = 1e9;
    this.guides.forEach(function (s) {
      var w = apply(now.M, s.b), aa = altAzOf(w);
      if (aa[0] < 8) return;
      var d = sepDeg(s.b, b);
      if (d < 0.3 || d > 40) return;
      var score = d + (s.mag - 1) * 4;
      if (score < bs) { bs = score; best = { s: s, d: d, aa: aa }; }
    });
    if (!best) return null;
    var dAz = ((taa[1] - best.aa[1] + 540) % 360) - 180, dx = dAz * Math.cos((taa[0] + best.aa[0]) / 2 * D), dy = taa[0] - best.aa[0];
    var mag = Math.hypot(dx, dy), parts = [];
    if (Math.abs(dy) > mag * 0.38) parts.push(dy > 0 ? 'up' : 'down');
    if (Math.abs(dx) > mag * 0.38) parts.push(dx > 0 ? 'to the right' : 'to the left');
    return { star: best.s.name, starMag: Math.round(best.s.mag * 10) / 10, deg: Math.round(best.d * 10) / 10, text: 'From ' + best.s.name + ', go ' + hands(best.d) + ' ' + parts.join(' and ') + '.' };
  },

  // The best of the sky now for this gear: famous first, easy beats hard, high
  // beats low, no more than two of a kind, objects that suit the gear's field.
  tour: function (now) {
    var gear = now.gear, cands = [], dark = now.sunAA[0] < -12;
    this.visible.forEach(function (o) {
      if (o.alt < 15) return;
      var fit = 0, deg = o.maj / 60;
      if (gear === 'telescope' && deg > 1.3) fit = -1.6;
      if (gear === 'smart' && deg > 2) fit = -1.2;
      if (gear === 'binoculars' && o.maj < 2) fit = -1.4;
      if (gear === 'eye' && (o.fame < 4 || o.margin < 0.8)) return;
      cands.push({ o: o, score: o.fame + Math.min(o.margin, 3) * 0.35 + (o.alt > 30 ? 0.4 : 0) + fit, kind: o.kind });
    });
    this.bodies.forEach(function (b) {
      if (b.alt < 6 || b.margin < 0) return;
      if (b.id === 'moon' && b.p.illum < 0.04) return;
      cands.push({ o: b, score: b.fame + { eye: 1.0, binoculars: 1.1, telescope: 1.6, smart: 1.1 }[gear] + (b.alt > 20 ? 0.4 : 0) + (gear === 'eye' && b.id === 'moon' ? -1 : 0), kind: b.kind === 'moon' ? 'moon' : 'planet' });
    });
    var showStars = this.showStars, M = now.M, lm = now.lm;
    showStars.forEach(function (st) {
      var aa = altAzOf(apply(M, st.b));
      st.alt = aa[0];
      st.margin = bodyMargin(st, gear, lm, Math.max(1, aa[0]));
      if (aa[0] < 12 || st.margin < 0) return;
      var fit = st.best === gear ? 1 : gear === 'eye' ? 0 : gear === 'binoculars' ? -1.5 : -3;
      if (st.best === 'telescope' && gear === 'eye') fit = -4;
      cands.push({ o: st, score: st.fame + fit + (aa[0] > 30 ? 0.4 : 0), kind: 'star' });
    });
    if (this.shower && this.shower.alt > 10) cands.push({ o: this.shower, score: gear === 'eye' ? 7 : 3.5, kind: 'shower' });
    cands.sort(function (a, b) { return b.score - a.score; });
    var picked = [], perKind = {};
    cands.forEach(function (c) {
      if (picked.length >= 8) return;
      var cap = c.kind === 'planet' ? 3 : 2;
      if ((perKind[c.kind] || 0) >= cap) return;
      // A faint neighbour of something already on the tour is left for the reader to find beside it.
      if (c.o.b && picked.some(function (p) { return p.o.b && sepDeg(p.o.b, c.o.b) < 1.2; })) return;
      perKind[c.kind] = (perKind[c.kind] || 0) + 1;
      picked.push(c);
    });
    var self = this;
    var count = this.visible.filter(function (o) { return o.alt > 10; }).length + this.bodies.filter(function (b) { return b.alt > 5 && b.margin >= 0 && (b.id !== 'moon' || b.p.illum > 0.04); }).length;
    return {
      gear: gear, sky: now.kind, label: label12(Math.round(now.hour * 12) / 12), phase: now.sunAA[0] > -0.83 ? 'day' : dark ? 'dark' : 'twilight', count: count,
      stops: picked.map(function (c) { return self.brief(now, c.o); }),
    };
  },

  brief: function (now, o) {
    var aa = altAzOf(apply(now.M, o.b)), m = o.margin == null ? 3 : o.margin;
    return { id: o.id, name: o.name, kind: o.kind, kindLabel: KIND[o.kind] || o.kind, ease: m >= 2 ? 'easy' : m >= 0.8 ? 'visible' : 'hard',
      alt: Math.round(aa[0]), az: Math.round(aa[1]), where: height(aa[0]) + ' ' + compass(aa[1]), mag: o.mag == null ? null : Math.round(o.mag * 10) / 10 };
  },

  thing: function (id) {
    if (id === 'shower') return this.shower;
    var b = this.bodies && this.bodies.filter(function (x) { return x.id === id; })[0];
    var st = this.showStars.filter(function (x) { return x.id === id; })[0];
    return b || st || this.byId[id] || null;
  },

  // Everything the page's card and eyepiece need about the focused object.
  focusInfo: function (now, o) {
    var br = this.brief(now, o), g = GEAR[now.gear], fov = g.fov || 30, field = [], self = this;
    var t = tangents(o.b), upW = [0, 1, 0], ctr = apply(now.M, o.b);
    // Eyepiece axes: up toward the zenith, right along the horizon.
    var right = norm(cross(ctr, upW)), up = cross(right, ctr);
    {
      var lim = Math.min(6.5, now.lm + g.gain);
      this.stars.forEach(function (s) {
        if (s.mag > lim) return;
        var d = sepDeg(s.b, o.b);
        if (d > fov * 0.75) return;
        var w = apply(now.M, s.b), dx = (w[0] - ctr[0]) * right[0] + (w[1] - ctr[1]) * right[1] + (w[2] - ctr[2]) * right[2], dy = (w[0] - ctr[0]) * up[0] + (w[1] - ctr[1]) * up[1] + (w[2] - ctr[2]) * up[2];
        field.push([Math.round(dx / D * 1000) / 1000, Math.round(dy / D * 1000) / 1000, s.mag, s.ci == null ? 0.6 : s.ci]);
      });
    }
    // Which way the object's major axis lies in the eyepiece, and the Sun's side for phases.
    var paDir = [], pa = (o.pa || 0) * D;
    for (var k = 0; k < 3; k++) paDir.push(t.north[k] * Math.cos(pa) + t.east[k] * Math.sin(pa));
    var pw = apply(now.M, paDir), axisAngle = Math.atan2(pw[0] * up[0] + pw[1] * up[1] + pw[2] * up[2], pw[0] * right[0] + pw[1] * right[1] + pw[2] * right[2]) / D;
    var info = Object.assign(br, { up: br.alt > 0, margin: Math.round((o.margin == null ? 3 : o.margin) * 10) / 10, sizeArcmin: o.maj || null, ratio: o.maj ? o.min / o.maj : 1, axisAngle: Math.round(axisAngle),
      distance: o.dist || null, fact: o.fact || '', fame: o.fame, gear: now.gear, fov: g.fov, fovH: g.fovH || g.fov, field: field, hop: null });
    if (o.kind === 'planet' || o.kind === 'moon') {
      var sunW = apply(now.M, base(now.ss.sun.ra, now.ss.sun.dec)), sx = sunW[0] * right[0] + sunW[1] * right[1] + sunW[2] * right[2], sy = sunW[0] * up[0] + sunW[1] * up[1] + sunW[2] * up[2];
      info.litAngle = Math.round(Math.atan2(sy, sx) / D);
      info.illum = Math.round(o.p.illum * 100) / 100;
      info.arcsec = o.p.arcsec ? Math.round(o.p.arcsec * 10) / 10 : 1865;
      if (o.p.ringTilt != null) info.ringTilt = Math.round(o.p.ringTilt * 10) / 10;
      if (o.id === 'moon') info.phaseName = moonName(o.p);
      info.mag = Math.round(o.p.mag * 10) / 10;
      info.distance = null;
    } else if (o.id === 'shower') {
      var rates = {};
      Object.keys(SKIES).forEach(function (k) { rates[k] = Math.round(showerRate(o, br.alt, SKIES[k].lm)); });
      info.perHour = Math.round(showerRate(o, br.alt, now.lm));
      info.rates = rates;
      info.hop = this.hopTo(now, o.b);
    } else {
      info.hop = this.hopTo(now, o.b);
    }
    return info;
  },

  aimAt: function (b) {
    // Keep the horizon (and its compass) in view unless the object is too high for both.
    var aa = altAzOf(apply(this.now.M, b)), half = this.view.fov / 2, pitch = Math.max(14, Math.min(58, aa[0] - 6, Math.max(half - 9, aa[0] - half + 9)));
    this.goal = { yaw: aa[1] * D, pitch: pitch * D };
    if (aa[0] < 0) this.goal.pitch = 10 * D;
  },

  frame: function (t) {
    var ctx = this.ctx, P = ctx.params || {}, now = this.now = this.sky(P), self = this;
    var placeKey = [now.lat, now.lon, now.tz, now.day, now.kind, now.gear].join();
    if (placeKey !== this.placeKey || this.fadeAt == null || Math.abs(now.hour - this.fadeAt) >= 0.05) {
      this.shower = showerOn(now.ms);
      if (this.shower) { this.shower.b = base(this.shower.ra, this.shower.dec); this.shower.kind = 'shower'; this.shower.fame = 4; this.shower.margin = 3;
        this.shower.alt = altAzOf(apply(now.M, this.shower.b))[0]; this.shower.mag = null; }
      this.seen = this.fade(now);
      this.bodies = this.solar(now);
      this.fadeAt = now.hour;
    }
    var label = label12(Math.round(now.hour * 12) / 12), night = this.night(now);
    if (placeKey !== this.placeKey || label !== this.label) {
      ctx.emit('story', { label: label, phase: now.sunAA[0] > -0.83 ? 'day' : now.sunAA[0] < -12 ? 'dark' : 'twilight', sunAlt: Math.round(now.sunAA[0]), limit: Math.round(now.lm * 10) / 10,
        night: night, moon: { up: now.moonAA[0] > 0, alt: Math.round(now.moonAA[0]), illum: Math.round(now.ss.moon.illum * 100), name: moonName(now.ss.moon) },
        shower: this.shower ? { name: this.shower.name, short: this.shower.short, perHour: Math.round(showerRate(this.shower, this.shower.alt, now.lm)), up: this.shower.alt > 0 } : null,
        place: { lat: now.lat, lon: now.lon }, stars: this.seen });
      this.label = label;
    }
    var half = Math.floor(now.hour * 2);
    if (placeKey !== this.placeKey || half !== this.half) {
      this.half = half;
      this.tourVal = this.tour(now);
      ctx.emit('tour', this.tourVal);
    }
    var first = this.placeKey == null;
    this.placeKey = placeKey;
    // The focus: turn to it and tell the page about it.
    var fid = P.focus || '';
    var fo = fid ? this.thing(fid) : null;
    if (fid !== this.fid) {
      this.fid = fid; this.fLabel = null;
      if (fo) { this.aimAt(fo.b); this.userAt = -1e9; }
      if (first && this.goal) { this.view.yaw = this.goal.yaw; this.view.pitch = this.goal.pitch; }
    }
    if (fo && (label !== this.fLabel || placeKey !== this.fKey)) { this.fLabel = label; this.fKey = placeKey; ctx.emit('focus', this.focusInfo(now, fo)); this.focusShapes(now, fo); }
    if (!fo) { this.focusRing.n = 0; this.fovRing.n = 0; this.hop.n = 0; }
    // Follow the focus as the sky turns, unless the reader has taken the view.
    if (fo && performance.now() - (this.userAt || -1e9) > 5000 && !this.goal) this.aimAt(fo.b);
    if (!fo && first && !this.goal) { this.view.yaw = 150 * D; this.view.pitch = 35 * D; }
    var v = this.view;
    if (this.goal) {
      var dy = ((this.goal.yaw - v.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      v.yaw += dy * 0.07; v.pitch += (this.goal.pitch - v.pitch) * 0.07;
      if (Math.abs(dy) < 0.002 && Math.abs(this.goal.pitch - v.pitch) < 0.002) this.goal = null;
    }
    var dir = dirOf(v.pitch / D, v.yaw / D), w = ctx.width || 800, h = ctx.height || 500;
    var aspect = w / h, vf = aspect < 1 ? Math.min(110, v.fov * 1.25) : v.fov;
    var Pm = T.mat4.perspective(vf * D, aspect, 0.1, 1000), V = T.mat4.lookAt([0, 0, 0], dir, [0, 1, 0]);
    var VP = T.mat4.mul(Pm, V), cam = this.cam = { VP: VP, eye: [0, 0, 0] }, skyCam = { VP: T.mat4.mul(VP, mat4Of(now.M)), eye: [0, 0, 0] };
    var S = now.S, gl = ctx.gl, sky = skyColor(S, now.sunAA[0], now.moonAA[0], now.ss.moon.illum);
    ctx.clear([sky[0] / 255, sky[1] / 255, sky[2] / 255, 1]);
    var gc = 'rgb(' + (now.sunAA[0] > -12 ? [255, 160, 110] : S.glow).join(',') + ')', ga = now.sunAA[0] > -12 ? 0.6 : S.glowA;
    for (var b2 = 0; b2 < this.bands.length; b2++) this.bands[b2].draw(cam, { color: gc, unlit: true, blend: true, depthWrite: false, alpha: ga * 0.55 * Math.pow(1 - b2 / 26, 2.4) });
    this.star.draw(skyCam, { unlit: true, blend: true, depthWrite: false });
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    var night = Math.max(0, Math.min(1, (-now.sunAA[0] - 4) / 8));
    if (P.figures !== false && night > 0) this.figures.draw(skyCam, '#6f86b8', 0.42 * night);
    Object.keys(this.outlines).forEach(function (k) { if (self.outlines[k].n) self.outlines[k].draw(skyCam, OUTLINE[k], 0.75 * Math.max(0.35, night)); });
    if (this.hop.n) this.hop.draw(skyCam, '#ffd28a', 0.8);
    if (this.fovRing.n) this.fovRing.draw(skyCam, '#ffffff', 0.55);
    if (this.focusRing.n) this.focusRing.draw(skyCam, '#ffd28a', 0.95);
    this.meteor(skyCam, t);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.drawBodies(cam, now);
    this.hills.draw(cam, { color: S.land, unlit: true });
    this.ground.draw(cam, { color: S.land, unlit: true });
    this.labelAll(cam, w, h, now, fo);
  },

  focusShapes: function (now, o) {
    var t = tangents(o.b), ring = function (rad, rect) {
      var out = [], N = 64, pts = [];
      for (var i = 0; i <= N; i++) {
        var th = i / N * Math.PI * 2, a = rad * Math.cos(th), b = (rect ? rect : rad) * Math.sin(th);
        if (rect) { var s = i / N * 4, side = Math.floor(s) % 4, f = s - Math.floor(s); a = [rad, rad - 2 * rad * f, -rad, -rad + 2 * rad * f][side]; b = [-rect + 2 * rect * f, rect, rect - 2 * rect * f, -rect][side]; }
        var p = norm([o.b[0] + t.east[0] * a * D + t.north[0] * b * D, o.b[1] + t.east[1] * a * D + t.north[1] * b * D, o.b[2] + t.east[2] * a * D + t.north[2] * b * D]);
        pts.push([p[0] * R * 0.994, p[1] * R * 0.994, p[2] * R * 0.994]);
      }
      for (var j = 0; j < N; j++) out.push(pts[j][0], pts[j][1], pts[j][2], pts[j + 1][0], pts[j + 1][1], pts[j + 1][2]);
      return out;
    };
    var size = Math.max(0.9, (o.maj || 30) / 120 + 0.6);
    this.focusRing.set(ring(size)); this.focusRing.n = 1;
    var g = GEAR[now.gear];
    if (g.fov) { this.fovRing.set(now.gear === 'smart' ? ring(g.fov / 2, g.fovH / 2) : ring(g.fov / 2)); this.fovRing.n = 1; } else this.fovRing.n = 0;
    var hop = this.hopTo(now, o.b);
    if (hop && o.kind !== 'planet' && o.kind !== 'moon') {
      var s = this.guides.filter(function (x) { return x.name === hop.star; })[0];
      if (s) {
        var a = s.b, b = o.b, ang = sepDeg(a, b), segs = [], steps = Math.max(2, Math.ceil(ang / 1.5)), prev = a;
        for (var q = 1; q <= steps; q++) {
          var f = q / steps, s0 = Math.sin((1 - f) * ang * D) / Math.sin(ang * D), s1 = Math.sin(f * ang * D) / Math.sin(ang * D);
          var p = [a[0] * s0 + b[0] * s1, a[1] * s0 + b[1] * s1, a[2] * s0 + b[2] * s1];
          segs.push(prev[0] * R * 0.993, prev[1] * R * 0.993, prev[2] * R * 0.993, p[0] * R * 0.993, p[1] * R * 0.993, p[2] * R * 0.993);
          prev = p;
        }
        this.hop.set(segs); this.hop.n = 1; this.hopStar = s;
      }
    } else { this.hop.n = 0; this.hopStar = null; }
  },

  drawBodies: function (cam, now) {
    var self = this, sunW = apply(now.M, base(now.ss.sun.ra, now.ss.sun.dec));
    this.bodies.forEach(function (b) {
      if (b.alt < -2) return;
      var w = apply(now.M, b.b), dist = R * 0.97;
      if (b.id === 'moon') {
        // Drawn twice life size; lit from the Sun, so it shows its phase.
        var r = dist * Math.tan(0.52 * D);
        self.ball.draw(cam, { at: [w[0] * dist, w[1] * dist, w[2] * dist], scale: [r, r, r], color: '#f3efe2', light: sunW });
      } else {
        var rr = dist * Math.tan((0.12 + 0.05 * Math.max(0, -b.mag)) * D);
        self.ball.draw(cam, { at: [w[0] * dist, w[1] * dist, w[2] * dist], scale: [rr, rr, rr], color: PCOLOR[b.id], unlit: true, blend: true, alpha: b.margin >= 0 ? 1 : 0.35 });
      }
    });
  },

  meteor: function (skyCam, t) {
    var sh = this.shower, now = this.now, dt = this.lastT == null ? 0 : Math.min(0.1, (t - this.lastT) / 1000);
    this.lastT = t;
    if (!sh) return;
    var rate = showerRate(sh, altAzOf(apply(now.M, sh.b))[0], now.lm);
    if (!this.e1 || this.e1Of !== sh.short) { var tt = tangents(sh.b); this.e1 = tt.east; this.e2 = tt.north; this.e1Of = sh.short; }
    this.carry = (this.carry || 0) + rate / 60 * dt;
    while (this.carry >= 1) { this.carry -= 1; this.meteors.push({ a: Math.random() * Math.PI * 2, off: (8 + Math.random() * 45) * D, len: (5 + Math.random() * 20) * D, t0: t, ms: 450 + Math.random() * 550, size: 0.6 + Math.random() * 0.8 }); }
    this.meteors = this.meteors.filter(function (m) { return t - m.t0 < m.ms; });
    var MAX = this.MAX, n = 0, off = new Float32Array(MAX * 3), sc = new Float32Array(MAX * 3), col = new Uint8Array(MAX * 4), up = new Float32Array(MAX * 3), M1 = now.M[1], rb = sh.b, e1 = this.e1, e2 = this.e2;
    var along = function (a, ang, r) { var c = Math.cos(ang), s = Math.sin(ang), ca = Math.cos(a), sa = Math.sin(a); return [0, 1, 2].map(function (k) { return (rb[k] * c + (e1[k] * ca + e2[k] * sa) * s) * R * r; }); };
    var put = function (a, b, wd, rgb, alpha) {
      if (n >= MAX) return;
      var d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(d[0], d[1], d[2]);
      if (len < 1e-3) return;
      off.set(a, n * 3); sc.set([wd, len, wd], n * 3); up.set([d[0] / len, d[1] / len, d[2] / len], n * 3);
      col.set([rgb[0], rgb[1], rgb[2], Math.round(255 * Math.max(0, Math.min(1, alpha)))], n * 4); n++;
    };
    this.meteors.forEach(function (m) {
      var k = Math.min(1, (t - m.t0) / m.ms), head = m.off + m.len * Math.min(1, k * 1.2), tail = Math.max(m.off, head - m.len * 0.75);
      var life = k < 0.15 ? k / 0.15 : k > 0.7 ? (1 - k) / 0.3 : 1, hp = along(m.a, head, 0.97), tp = along(m.a, tail, 0.97);
      if (M1[0] * hp[0] + M1[1] * hp[1] + M1[2] * hp[2] < 0) return;
      put(tp, hp, 0.3 * m.size, [130, 195, 255], 0.28 * life);
      put(tp, hp, 0.1 * m.size, [240, 248, 255], life);
    });
    this.streak.set('offset', off); this.streak.set('scale', sc); this.streak.set('color', col); this.streak.set('up', up);
    if (n) this.streak.draw(skyCam, { unlit: true, blend: true, depthWrite: false, n: n });
  },

  labelAll: function (cam, w, h, now, fo) {
    var items = [], at = function (b, r) { var v = apply(now.M, b); return [v[0] * R * (r || 1), v[1] * R * (r || 1), v[2] * R * (r || 1)]; };
    var onScreen = function (p) {
      var q = T.mat4.project(cam.VP, p, w, h);
      if (!q || q[0] < 20 || q[0] > w - 60 || q[1] < 16 || q[1] > h - 6) return null;
      return q;
    };
    var put = function (p, text, o) { if (p[1] < -2 || !onScreen(p)) return; items.push(Object.assign({ p: p, text: text, color: '#e9eef6', size: 12, weight: 500, align: 'left' }, o || {})); };
    var stops = (this.tourVal && this.tourVal.stops) || [], self = this, small = w < 640;
    stops.forEach(function (s, i) {
      var th = self.thing(s.id);
      if (!th) return;
      var isF = fo && fo.id === s.id;
      put(at(th.b), (i + 1) + '  ' + s.name, { color: isF ? '#ffd28a' : '#f3f6fb', size: isF ? 14 : 12.5, weight: isF ? 700 : 600 });
    });
    if (fo && !stops.some(function (s) { return s.id === fo.id; })) put(at(fo.b), fo.name, { color: '#ffd28a', size: 14, weight: 700 });
    this.bodies.forEach(function (b) {
      if (stops.some(function (s) { return s.id === b.id; }) || (fo && fo.id === b.id)) return;
      if (b.id === 'moon' || b.mag < 1.5) put(at(b.b), b.name, { color: '#d8dde6', size: 11.5 });
    });
    if (this.hopStar && fo) put(at(this.hopStar.b), this.hopStar.name, { color: '#ffd28a', size: 11.5 });
    // Bright stars are named unless a tour stop sits close by.
    var near = stops.map(function (s) { var th = self.thing(s.id); return th && th.b; }).filter(Boolean);
    if (!small) this.guides.forEach(function (s) {
      if (s.mag >= 0.6 || s === self.hopStar || near.some(function (b) { return sepDeg(b, s.b) < 6; })) return;
      put(at(s.b), s.name, { color: '#8b98ad', size: 10.5 });
    });
    // The compass, on the ground just below the horizon; the way you face is lit.
    var yawDeg = ((this.view.yaw / D) % 360 + 360) % 360, facing = Math.round(yawDeg / 45) % 8;
    [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]].forEach(function (c, i) {
      var d = dirOf(-4, c[1]), p = [d[0] * R, d[1] * R, d[2] * R], main = c[0].length === 1;
      if (!onScreen(p)) return;
      items.push({ p: p, text: c[0], align: 'center', weight: 800, size: main ? 17 : 13, color: i === facing ? '#ffd28a' : main ? '#dfe6f0' : '#9aa6b8' });
    });
    var pitchDeg = Math.round(this.view.pitch / D);
    var viewKey = facing + ':' + Math.round(pitchDeg / 10);
    if (viewKey !== this.viewKey) {
      this.viewKey = viewKey;
      this.ctx.emit('view', { facing: COMPASS[facing], az: Math.round(yawDeg), alt: pitchDeg });
    }
    this.labels.update(items, cam);
  },
});

function starColor(ci) {
  var stops = [[-0.3, [170, 195, 255]], [0, [228, 236, 255]], [0.4, [252, 250, 244]], [0.8, [255, 236, 206]], [1.2, [255, 214, 168]], [2, [255, 178, 130]]];
  for (var i = 1; i < stops.length; i++) if (ci <= stops[i][0]) {
    var a = stops[i - 1], b = stops[i], t = (ci - a[0]) / (b[0] - a[0]);
    return [0, 1, 2].map(function (k) { return a[1][k] + (b[1][k] - a[1][k]) * Math.max(0, t); });
  }
  return stops[stops.length - 1][1];
}
// The sky's colour: day blue through twilight to the night of this kind of sky; a bright Moon lifts it.
function skyColor(S, sunAlt, moonAlt, illum) {
  var day = [74, 122, 186], tw1 = [44, 66, 118], tw2 = [18, 26, 52], n = S.night, mix = function (a, b, f) { return [0, 1, 2].map(function (k) { return a[k] + (b[k] - a[k]) * f; }); };
  var c = sunAlt > 0 ? day : sunAlt > -6 ? mix(tw1, day, (sunAlt + 6) / 6) : sunAlt > -12 ? mix(tw2, tw1, (sunAlt + 12) / 6) : sunAlt > -18 ? mix(n, tw2, (sunAlt + 18) / 6) : n;
  if (moonAlt > 0 && sunAlt < -6) c = mix(c, [32, 42, 70], illum * 0.5 * Math.min(1, moonAlt / 25));
  return c;
}
