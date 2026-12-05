// What a watcher can see: a limiting magnitude for each kind of gear under
// each sky, against an object's magnitude made "harder" for how spread out
// its light is. Tuned against the standard observing lists (naked-eye,
// binocular and small-telescope Messier objects).
var LM = { city: 4.0, suburb: 5.3, rural: 6.0, dark: 6.5 };
var GEAR = {
  eye: { name: 'your eyes', gain: 0, fov: 100 },
  binoculars: { name: '10×50 binoculars', gain: 4.0, fov: 6.5 },
  telescope: { name: 'an 8-inch telescope', gain: 7.0, fov: 1.1 },
  smart: { name: 'a smart telescope', gain: 0, fov: 1.3 },
};
function surface(o) {
  if (o.surface_brightness) return o.surface_brightness;
  var area = Math.PI / 4 * o.major_arcmin * o.minor_arcmin * 3600;
  return o.mag + 2.5 * Math.log10(Math.max(1, area));
}
// How much harder than a star of the same magnitude the object is.
function spread(o) {
  var k = o.kind, big = o.major_arcmin;
  if (k === 'galaxy') return 0.6 + 0.5 * Math.max(0, surface(o) - 22.5);
  if (k === 'globular') return 0.6;
  if (k === 'cluster' || k === 'starcloud') return 0.2 + 0.15 * Math.log2(Math.max(1, big / 10));
  if (k === 'planetary') return big < 1.5 ? 0.3 : 1.0 + 0.3 * Math.log2(big / 1.5);
  if (k === 'reflection') return 1.6;
  if (k === 'remnant') return 2.2;
  if (k === 'nebula') return 0.3 + 0.15 * Math.log2(Math.max(1, big / 10));
  return 2;
}
// How much fainter than the sky's glow each kind of gear can pick out a cloud
// (in magnitudes per square arcsecond); a telescope's nebula filter helps.
var SKY_SB = { city: 18.0, suburb: 19.8, rural: 21.0, dark: 21.7 };
var SB_GAIN = { eye: 0.6, binoculars: 1.6, telescope: 2.8 };
var DIFFUSE = { galaxy: 1, nebula: 1, reflection: 1, remnant: 1, dark: 1 };
var FILTERED = { nebula: 1, remnant: 1, planetary: 1, dark: 1 };
// Limiting magnitude of the sky now: twilight and moonlight brighten it.
function skyLimit(sky, sunAlt, moonAlt, moonIllum) {
  var lm = LM[sky];
  if (sunAlt > -18) lm = Math.min(lm, sunAlt > -6 ? 1 : 1 + (lm - 1) * (-6 - sunAlt) / 12);
  if (moonAlt > 0) lm -= moonIllum * Math.max(0, lm - 3.5) * 0.55 * Math.min(1, moonAlt / 20 + 0.3);
  return lm;
}
// How far inside the limit the object is (≥ 0 visible; ≥ 2 easy).
function margin(o, gear, lm, alt, sky) {
  sky = sky || 'dark';
  var ext = alt > 0 ? 0.25 * (1 / Math.max(0.1, Math.sin((alt + 244 / (165 + 47 * Math.pow(alt, 1.1))) * Math.PI / 180)) - 1) : 99;
  if (o.kind === 'dark') {
    if (gear === 'smart') return 1.5 - ext;
    if (gear === 'telescope') return lm >= 6.4 ? -0.3 - ext : -3;
    return -5;
  }
  var eff = o.mag + spread(o) + ext, lost = 6.5 - lm, lim;
  if (gear === 'smart') {
    lim = 15.5;
    // Stacked photos with a dual-band filter cut through light pollution for glowing gas.
    eff += FILTERED[o.kind] ? 0.15 * lost : DIFFUSE[o.kind] ? 0.5 * lost : 0.35 * lost;
    return lim - eff;
  }
  lim = lm + GEAR[gear].gain;
  if (DIFFUSE[o.kind]) eff += (o.kind === 'galaxy' ? 0.6 : 0.4) * lost;
  var m = lim - eff;
  // Big, faint clouds of gas also need their glow to beat the sky's own glow.
  if (o.kind === 'nebula' || o.kind === 'remnant' || o.kind === 'reflection') {
    var skySB = SKY_SB[sky] - 1.2 * Math.max(0, LM[sky] - lm), core = surface(o) - (o.core_boost || 0.6) + ext;
    var sbm = skySB + SB_GAIN[gear] - core;
    m = Math.min(m, sbm);
  }
  return m;
}
if (typeof module !== 'undefined') module.exports = { LM: LM, GEAR: GEAR, margin: margin, skyLimit: skyLimit, spread: spread, surface: surface };
