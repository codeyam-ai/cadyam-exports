// A north-up minimap for the town walks, and a larger bird's-eye map of the area around the tile.
// <div class="walkmap" data-for="viz" data-map="assets/x-map.jpg" data-area="assets/x-area.jpg"
//      data-half="350" data-area-half="1100" data-tiles='[{"name": "...", "href": "...", "cx": 700, "cz": 0, "half": 350}]'></div>
// It listens to the view's viz:pose ({x, z, yaw, mode}) and drives it with setParams({goto, mode}).
// A click on the small map walks there; the expand button opens the area map, where a click inside this
// tile walks there and a click on a neighbouring tile opens that page at the same spot (#at=x,z,yaw).
(function () {
  var el = document.querySelector('.walkmap'); if (!el) return;
  var viz = document.getElementById(el.dataset.for || 'viz');
  var HALF = +el.dataset.half || 350, AH = +el.dataset.areaHalf || 1100;
  var tiles = []; try { tiles = JSON.parse(el.dataset.tiles || '[]'); } catch (e) {}
  var pose = null, presses = 1000;
  var css = document.createElement('style');
  css.textContent = [
    '.walkmap{position:absolute;width:170px;height:170px;z-index:4;border:2px solid rgba(255,255,255,.85);box-shadow:0 2px 12px rgba(0,0,0,.35);background:#333 center/cover no-repeat;cursor:crosshair;overflow:hidden;touch-action:none}',
    '.walkmap canvas{position:absolute;inset:0;width:100%;height:100%}',
    '.walkmap .wm-n{position:absolute;left:5px;top:3px;font:700 11px/1 system-ui,sans-serif;color:#fff;text-shadow:0 1px 2px #000}',
    '.walkmap button.wm-x{position:absolute;right:4px;top:4px;width:26px;height:26px;border:0;border-radius:3px;background:rgba(0,0,0,.6);color:#fff;font:16px/26px system-ui,sans-serif;cursor:pointer;padding:0}',
    '.wm-big{position:fixed;inset:0;z-index:2147482000;background:rgba(10,12,14,.82);display:none;place-items:center}',
    '.wm-big.on{display:grid}',
    '.wm-big .wm-box{position:relative;width:min(86vmin,900px);height:min(86vmin,900px);background:#222 center/cover no-repeat;box-shadow:0 8px 40px rgba(0,0,0,.6);cursor:crosshair}',
    '.wm-big canvas{position:absolute;inset:0;width:100%;height:100%}',
    '.wm-big .wm-cap{position:absolute;left:0;right:0;bottom:-34px;text-align:center;color:#eee;font:14px/1.3 system-ui,sans-serif}',
    '.wm-big .wm-close{position:absolute;right:-6px;top:-40px;border:0;background:none;color:#fff;font:28px/1 system-ui,sans-serif;cursor:pointer}',
    '.wm-edge{position:absolute;z-index:5;left:50%;top:50%;transform:translate(-50%,-50%);padding:12px 18px;border:0;border-radius:4px;background:rgba(20,24,26,.88);color:#fff;font:600 15px/1.2 system-ui,sans-serif;cursor:pointer;display:none;box-shadow:0 4px 18px rgba(0,0,0,.4)}',
    '.wm-edge.on{display:block}'
  ].join('\n');
  document.head.appendChild(css);
  el.style.backgroundImage = 'url(' + el.dataset.map + ')';
  el.innerHTML = '<canvas></canvas><span class="wm-n">N ↑</span><button type="button" class="wm-x" title="Bigger map of the area" aria-label="Open the area map">⤢</button>';
  el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'Map of where you are; click to walk there');
  var cv = el.querySelector('canvas');
  var big = document.createElement('div'); big.className = 'wm-big';
  big.innerHTML = '<div class="wm-box"><canvas></canvas><button type="button" class="wm-close" aria-label="Close the map">×</button><div class="wm-cap"></div></div>';
  document.body.appendChild(big);
  var box = big.querySelector('.wm-box'), bcv = box.querySelector('canvas'), cap = box.querySelector('.wm-cap');
  box.style.backgroundImage = 'url(' + el.dataset.area + ')';
  cap.textContent = tiles.length ? 'Click inside the bright square to walk there, or on an outlined square to open that part of the city in 3D.' : 'Click inside the bright square to walk there.';
  var edge = document.createElement('button'); edge.type = 'button'; edge.className = 'wm-edge';
  (viz.parentNode || document.body).appendChild(edge);

  function fit(c) { var r = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); if (c.width !== Math.round(r.width * d)) { c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); } return d; }
  function arrow(g, x, y, yaw, s, walk) {
    var fx = Math.sin(yaw), fy = -Math.cos(yaw);
    if (!walk) { g.beginPath(); g.arc(x, y, s * 0.9, 0, 7); g.fillStyle = 'rgba(255,255,255,.25)'; g.fill(); }
    g.save(); g.translate(x, y); g.rotate(Math.atan2(fy, fx) + Math.PI / 2);
    g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.62, s * 0.7); g.lineTo(0, s * 0.35); g.lineTo(-s * 0.62, s * 0.7); g.closePath();
    g.fillStyle = '#ff5a36'; g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, s * 0.16); g.fill(); g.stroke(); g.restore();
  }
  function draw() {
    var d = fit(cv), g = cv.getContext('2d'); g.clearRect(0, 0, cv.width, cv.height);
    if (pose) arrow(g, (pose.x + HALF) / (2 * HALF) * cv.width, (pose.z + HALF) / (2 * HALF) * cv.height, pose.yaw, 9 * d, pose.mode === 'walk');
    if (big.classList.contains('on')) {
      var D = fit(bcv), G = bcv.getContext('2d'), W = bcv.width, k = W / (2 * AH), m = function (v) { return (v + AH) * k; };
      G.clearRect(0, 0, W, W);
      G.fillStyle = 'rgba(0,0,0,.42)'; G.fillRect(0, 0, W, W); G.clearRect(m(-HALF), m(-HALF), 2 * HALF * k, 2 * HALF * k);
      G.lineWidth = 2 * D; G.strokeStyle = '#fff'; G.strokeRect(m(-HALF), m(-HALF), 2 * HALF * k, 2 * HALF * k);
      tiles.forEach(function (t) {
        G.setLineDash([8 * D, 6 * D]); G.strokeStyle = '#ffd24a'; G.strokeRect(m(t.cx - t.half), m(t.cz - t.half), 2 * t.half * k, 2 * t.half * k); G.setLineDash([]);
        G.font = '600 ' + (14 * D) + 'px system-ui,sans-serif'; G.fillStyle = '#ffd24a'; G.textAlign = 'center'; G.fillText(t.name, m(t.cx), m(t.cz));
      });
      if (pose) arrow(G, m(pose.x), m(pose.z), pose.yaw, 12 * D, pose.mode === 'walk');
    }
  }
  function walkTo(x, z) {
    moved = true;
    var yaw = pose ? pose.yaw : 0;
    viz.setParams({ goto: [x.toFixed(1), z.toFixed(1), yaw.toFixed(2), 'walk', 0, 0.02].join(',') + ':' + (++presses), mode: 'walk' });
    viz.dispatchEvent(new CustomEvent('walkmap:goto', { detail: { x: x, z: z } }));
  }
  function local(e, c, half) { var r = c.getBoundingClientRect(); return [((e.clientX - r.left) / r.width * 2 - 1) * half, ((e.clientY - r.top) / r.height * 2 - 1) * half]; }
  function tileAt(x, z) { for (var i = 0; i < tiles.length; i++) { var t = tiles[i]; if (Math.abs(x - t.cx) < t.half && Math.abs(z - t.cz) < t.half) return t; } return null; }
  function open(t, x, z) { location.href = t.href + '#at=' + Math.round(x - t.cx) + ',' + Math.round(z - t.cz) + ',' + (pose ? pose.yaw.toFixed(2) : '0'); }
  el.addEventListener('click', function (e) { if (e.target.closest('.wm-x')) return; var p = local(e, cv, HALF); walkTo(p[0], p[1]); });
  el.querySelector('.wm-x').addEventListener('click', function () { big.classList.add('on'); draw(); });
  big.addEventListener('click', function (e) {
    if (e.target === big || e.target.closest('.wm-close')) { big.classList.remove('on'); return; }
    var p = local(e, bcv, AH);
    if (Math.abs(p[0]) < HALF - 3 && Math.abs(p[1]) < HALF - 3) { big.classList.remove('on'); walkTo(p[0], p[1]); return; }
    var t = tileAt(p[0], p[1]); if (t) open(t, p[0], p[1]);
  });
  addEventListener('keydown', function (e) { if (e.key === 'Escape') big.classList.remove('on'); });
  // at the tile's edge, offer the neighbouring tile on that side
  var near = null, start = null, moved = false;
  edge.addEventListener('click', function () {
    if (!near || !pose) return;
    // arrive 45 m inside the next tile, straight across the shared edge, facing into it
    var x = Math.max(near.cx - near.half + 45, Math.min(near.cx + near.half - 45, pose.x)), z = Math.max(near.cz - near.half + 45, Math.min(near.cz + near.half - 45, pose.z));
    var yaw = Math.atan2(x - pose.x, -(z - pose.z)); pose = { x: pose.x, z: pose.z, yaw: yaw, mode: pose.mode }; open(near, x, z);
  });
  viz.addEventListener('viz:pose', function (e) {
    pose = e.detail; draw(); near = null;
    // no offer until the walker has moved 10 m: arriving near an edge doesn't bounce straight back
    if (!start) start = { x: pose.x, z: pose.z }; if (!moved && Math.hypot(pose.x - start.x, pose.z - start.z) > 10) moved = true;
    // within 25 m of an edge, the tile beyond that edge (a corner offers the one you face)
    if (moved && pose.mode === 'walk' && (Math.abs(pose.x) > HALF - 25 || Math.abs(pose.z) > HALF - 25)) {
      var ox = Math.abs(pose.x) > HALF - 25 ? Math.sign(pose.x) : 0, oz = Math.abs(pose.z) > HALF - 25 ? Math.sign(pose.z) : 0;
      if (ox && oz) { if (Math.abs(Math.sin(pose.yaw)) > Math.abs(Math.cos(pose.yaw))) oz = 0; else ox = 0; }
      near = tileAt(pose.x + ox * 60, pose.z + oz * 60);
    }
    edge.classList.toggle('on', !!near); if (near) edge.textContent = 'Continue into ' + near.name + ' →';
  });
  addEventListener('resize', draw);
})();
