/* CadyamVizHold — the host page's held playback clock for captures
 * (`?hold=<ms>` on the page): reading it, which charts it waits on, and
 * where a held countdown stands. No page needed, so node's tests read it
 * alone. Shipped first in cadyam-viz.js, ahead of <cadyam-viz>.
 */
(function (root) {
  'use strict';
  if (root.CadyamVizHold) return;

  // The page query's `hold=<ms>`, or null for none.
  function holdFromAddress(search) {
    var m = /[?&]hold=(\d+(?:\.\d+)?)/.exec(search || '');
    return m ? +m[1] : null;
  }

  // Whether any of a chart's params (its paramSpecs) declares a `play`: the
  // charts a held page waits on to stop.
  function playable(specs) {
    return Object.keys(specs || {}).some(function (k) {
      return !!(specs[k] && typeof specs[k] === 'object' && specs[k].play);
    });
  }

  // A countdown of `total` ms stopped `startsIn` ms from its end: the ring's
  // dash offset (of a ring `ring` long: the share still to go) and the whole
  // seconds the cue shows, never under one. No total counts from startsIn.
  function heldCountdown(total, startsIn, ring) {
    total = total > 0 ? total : startsIn;
    var left = Math.min(total, startsIn);
    return { offset: ring * left / total, seconds: Math.max(1, Math.ceil(left / 1000)) };
  }

  root.CadyamVizHold = { holdFromAddress: holdFromAddress, playable: playable, heldCountdown: heldCountdown };
})(typeof window !== 'undefined' ? window : globalThis);

/* <cadyam-viz> — embed a CadYam visualization in any page or slide.
 *
 *   <script src="cadyam-viz.js"></script>
 *   <cadyam-viz src="films.viz.html" state="loss-zone" aspect="16/10"></cadyam-viz>
 *
 * Attributes: src, state (animates when changed), theme (light|dark|auto),
 * aspect (w/h; or size the element with CSS), mode (frame|inline), loading
 * (lazy, the default, or eager for a chart that is the page). Methods:
 * setState(id, {instant}) → Promise, setParams({name: value}), play(name),
 * pause(name), setLead(name, ms), .states, .paramSpecs, .paramState.
 * Events (bubbling): viz:ready {states, state, params},
 * viz:state {state, index}, viz:error {kind: 'unknown-state', state, states}
 * when asked for a state it doesn't have, viz:param {name, value, playing,
 * by, from, to, startsIn?} for every change of a playable param, and
 * viz:<name> for whatever the module emits (e.g. viz:select).
 * <cadyam-viz-timeline> (cadyam_viz_timeline.js, shipped in the same
 * cadyam-viz.js) is the standard scrubber for a playable param. CSS:
 * --viz-bg, --viz-font, --viz-ink, --viz-muted,
 * --viz-grid, --viz-accent, --viz-positive, --viz-negative and --viz-glow
 * (0..1) reach the chart, so it wears the host page's theme.
 *
 * mode="frame" (the default) runs each visualization in its own frame: the
 * safest choice, and any number can share a page. mode="inline" draws it
 * into the element's shadow root instead — sharing the page's fonts, sizing
 * and printing with it, one browsing context for every chart — from the
 * same src: the runtime (vizkit-runtime.js, loaded once per page) and the
 * chart's data (<name>.viz-data.json) sit beside the .viz.html. A module
 * that throws still blanks only its own view, but inline charts share the
 * page's main thread.
 */
(function () {
  'use strict';
  if (window.customElements && customElements.get('cadyam-viz')) return;
  var NS = 'cadyam-viz';
  // The theme tokens a host page may set on (or above) the element; each
  // passes to the chart, where ctx.theme reads them.
  var TOKENS = ['--viz-bg', '--viz-font', '--viz-ink', '--viz-muted', '--viz-grid',
    '--viz-accent', '--viz-positive', '--viz-negative', '--viz-glow',
    '--viz-inset-top', '--viz-inset-right', '--viz-inset-bottom', '--viz-inset-left'];
  // Where this script was loaded from: the runtime sits beside it.
  var HERE = document.currentScript && document.currentScript.src;
  // A held playback clock for captures (`?hold=<ms>` on the page): each
  // chart plays that long after its first run starts, then stops there, and
  // the page reports ready only once every playing chart has stopped.
  var Hold = window.CadyamVizHold;
  var HOLD = Hold.holdFromAddress(location.search);

  function CadyamViz() {
    return Reflect.construct(HTMLElement, [], CadyamViz);
  }
  CadyamViz.prototype = Object.create(HTMLElement.prototype);
  CadyamViz.prototype.constructor = CadyamViz;
  Object.setPrototypeOf(CadyamViz, HTMLElement);
  CadyamViz.observedAttributes = ['src', 'state', 'theme', 'aspect', 'mode'];

  CadyamViz.prototype.connectedCallback = function () {
    if (this._connected) return;
    this._connected = true;
    // Only fill in what the page's own CSS left at the defaults: the host's
    // layout (absolute, grid, flex…) always wins.
    var cs = getComputedStyle(this);
    if (cs.display === 'inline') this.style.display = 'block';
    if (cs.position === 'static') this.style.position = 'relative';
    this._applyAspect();
    this._waiters = [];
    this._start();
  };

  CadyamViz.prototype.disconnectedCallback = function () {
    this._connected = false;
    this._stop();
  };

  CadyamViz.prototype.attributeChangedCallback = function (name, old, val) {
    if (!this._connected || old === val) return;
    if (name === 'src' || name === 'mode') { this._stop(); this._start(); }
    else if (name === 'state' && val && val !== this._state) this.setState(val);
    else if (name === 'theme') {
      if (this._frame) this._frame.style.colorScheme = this._scheme();
      this._sendTheme();
    } else if (name === 'aspect') this._applyAspect();
  };

  CadyamViz.prototype._inline = function () {
    return this.getAttribute('mode') === 'inline';
  };

  CadyamViz.prototype._start = function () {
    this._ready = false;
    this._held = false;
    this._state = undefined;
    if (this._inline()) this._startInline();
    else this._startFrame();
  };

  CadyamViz.prototype._stop = function () {
    if (this._onMessage) window.removeEventListener('message', this._onMessage);
    this._onMessage = null;
    if (this._frame) this._frame.remove();
    this._frame = null;
    if (this._instance) this._instance.destroy();
    this._instance = null;
    this._token = (this._token || 0) + 1;
  };

  // ---- frame mode ---------------------------------------------------------

  CadyamViz.prototype._startFrame = function () {
    var self = this;
    var f = this._frame = document.createElement('iframe');
    f.setAttribute('title', this.getAttribute('aria-label') || 'Visualization');
    // Lazy unless the page says otherwise: a deck's chart is the slide
    // itself, so it loads at once (loading="eager").
    f.setAttribute('loading', this.getAttribute('loading') === 'eager' ? 'eager' : 'lazy');
    f.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;background:transparent';
    // A frame whose color-scheme differs from its element's is painted
    // opaque by the browser; matching them keeps the frame see-through.
    f.style.colorScheme = this._scheme();
    f.setAttribute('allowtransparency', 'true');
    this._onMessage = function (e) {
      if (e.source !== f.contentWindow) return;
      self._receive(e.data);
    };
    window.addEventListener('message', this._onMessage);
    f.src = (this.getAttribute('src') || '') + '#' + this._hash();
    // A shadow root left by inline mode would hide light-DOM children.
    (this.shadowRoot || this).appendChild(f);
  };

  // ---- inline mode --------------------------------------------------------

  CadyamViz.prototype._startInline = function () {
    var self = this, token = this._token;
    var src = this.getAttribute('src') || '';
    Promise.all([loadRuntime(src), loadData(src)]).then(function (got) {
      if (token !== self._token || !self._connected) return;
      self._instance = got[0].createInstance(self, got[1], self._hash(), function (m) {
        if (token === self._token && m && m.ns === NS) self._receive(m);
      });
    }).catch(function (e) {
      if (token !== self._token) return;
      var root = self.shadowRoot || self.attachShadow({ mode: 'open' });
      root.textContent = 'This visualization could not load: ' + (e && e.message || e);
    });
  };

  // `films.viz.html` → `films.viz-data.json`; a .json src is the data itself.
  function dataUrl(src) {
    var u = new URL(src, document.baseURI);
    if (!/\.json$/i.test(u.pathname)) u.pathname = u.pathname.replace(/(\.viz)?\.html?$/i, '') + '.viz-data.json';
    u.hash = '';
    return u.href;
  }

  var dataCache = {};
  function loadData(src) {
    var url = dataUrl(src);
    if (!dataCache[url]) {
      dataCache[url] = fetch(url).then(function (r) {
        if (!r.ok) throw new Error(url + ' answered ' + r.status);
        return r.json();
      });
      dataCache[url].catch(function () { delete dataCache[url]; });
    }
    return dataCache[url];
  }

  // One runtime per page, however many inline charts it has.
  var runtime = null;
  function loadRuntime(src) {
    if (window.VizkitRuntime) return Promise.resolve(window.VizkitRuntime);
    if (runtime) return runtime;
    runtime = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = new URL('vizkit-runtime.js', HERE || new URL(src, document.baseURI)).href;
      s.onload = function () {
        if (window.VizkitRuntime) resolve(window.VizkitRuntime);
        else reject(new Error('vizkit-runtime.js did not define the runtime'));
      };
      s.onerror = function () { runtime = null; reject(new Error('vizkit-runtime.js did not load')); };
      document.head.appendChild(s);
    });
    return runtime;
  }

  // ---- both modes ---------------------------------------------------------

  // What the chart says, whichever way it said it.
  CadyamViz.prototype._receive = function (m) {
    if (!m || m.ns !== NS) return;
    if (m.type === 'ready') {
      this._ready = true;
      this.states = m.states || [];
      this.paramSpecs = m.params || {};
      this._sendTheme();
      if (this._params) this._send({ type: 'params', values: this._params });
      var self = this;
      Object.keys(this._leads || {}).forEach(function (k) { self._send({ type: 'lead', name: k === '*' ? null : k, ms: self._leads[k] }); });
      var want = this.getAttribute('state');
      if (want && want !== m.state) this._send({ type: 'setState', state: want, instant: true });
      this.dispatchEvent(new CustomEvent('viz:ready', { bubbles: true, detail: { states: this.states, state: want || m.state, params: this.paramSpecs } }));
      // Everything the page wanted to say on ready has been said (a
      // timeline's countdown lead among it): autoplay may begin.
      this._send({ type: 'hello' });
      pageReady();
    } else if (m.type === 'param' && m.name) {
      var d = { name: m.name, value: m.value, playing: !!m.playing, by: m.by };
      ['from', 'to', 'startsIn', 'done', 'held'].forEach(function (k) { if (m[k] !== undefined) d[k] = m[k]; });
      (this.paramState || (this.paramState = {}))[m.name] = d;
      this.dispatchEvent(new CustomEvent('viz:param', { bubbles: true, detail: d }));
    } else if (m.type === 'held') {
      this._held = true;
      pageReady();
    } else if (m.type === 'state') {
      this._state = m.state;
      this._waiters = this._waiters.filter(function (w) {
        if (w.state === m.state || w.state === m.index) { w.resolve(m); return false; }
        return true;
      });
      this.dispatchEvent(new CustomEvent('viz:state', { bubbles: true, detail: { state: m.state, index: m.index } }));
    } else if (m.type === 'stateError') {
      // A state the chart doesn't have: warn with the ones it does, fail
      // the setState promise, and tell the page as viz:error.
      var valid = m.states || [];
      console.warn('<cadyam-viz src="' + (this.getAttribute('src') || '') + '">: no state “' + m.state +
        '”; its states are ' + (valid.length ? valid.join(', ') : '(none)'));
      var err = new Error('unknown state “' + m.state + '”; valid: ' + valid.join(', '));
      this._waiters = this._waiters.filter(function (w) {
        if (w.state === m.state) { w.reject(err); return false; }
        return true;
      });
      this.dispatchEvent(new CustomEvent('viz:error', { bubbles: true, detail: { kind: 'unknown-state', state: m.state, states: valid } }));
    } else if (m.type === 'event' && m.name) {
      this.dispatchEvent(new CustomEvent('viz:' + m.name, { bubbles: true, detail: m.detail }));
    }
  };

  CadyamViz.prototype._applyAspect = function () {
    var a = this.getAttribute('aspect');
    if (a && !this.style.height) this.style.aspectRatio = a.replace(':', '/');
  };

  CadyamViz.prototype._hash = function () {
    var hash = [];
    if (this.getAttribute('state')) hash.push('state=' + encodeURIComponent(this.getAttribute('state')));
    hash.push('mode=' + encodeURIComponent(this._mode()));
    if (HOLD != null) hash.push('hold=' + HOLD);
    return hash.join('&');
  };

  CadyamViz.prototype._mode = function () {
    var t = this.getAttribute('theme');
    return t === 'light' || t === 'dark' ? t : 'auto';
  };

  CadyamViz.prototype._scheme = function () {
    var m = this._mode();
    return m === 'auto' ? 'light dark' : m;
  };

  CadyamViz.prototype._send = function (m) {
    m.ns = NS;
    if (this._instance) this._instance.send(m);
    else if (this._frame && this._frame.contentWindow) this._frame.contentWindow.postMessage(m, '*');
  };

  CadyamViz.prototype._sendTheme = function () {
    var cs = getComputedStyle(this), vars = {};
    TOKENS.forEach(function (k) {
      var v = cs.getPropertyValue(k).trim();
      if (v) vars[k] = v;
    });
    // Web fonts the page loaded don't reach into a frame on their own: send
    // the stylesheets (Google Fonts links, @font-face sheets) along. An
    // inline chart is on the page, so it has them already.
    var fonts = [];
    if (!this._instance) {
      document.querySelectorAll('link[rel="stylesheet"]').forEach(function (l) {
        if (/font/i.test(l.href)) fonts.push(l.href);
      });
    }
    this._send({ type: 'theme', mode: this._mode(), vars: vars, fonts: fonts });
  };

  CadyamViz.prototype.setState = function (state, opts) {
    var self = this;
    return new Promise(function (resolve, reject) {
      if (state === self._state) return resolve({ state: state });
      self._waiters.push({ state: state, resolve: resolve, reject: reject });
      var go = function () { self._send({ type: 'setState', state: state, instant: !!(opts && opts.instant) }); };
      if (self._ready) go();
      else self.addEventListener('viz:ready', go, { once: true });
    });
  };

  // Set the module's params (any subset): {year: 2024, minMag: 6}. Values
  // set before the chart is ready are sent when it is.
  CadyamViz.prototype.setParams = function (values) {
    this._params = Object.assign(this._params || {}, values || {});
    if (this._ready) this._send({ type: 'params', values: values || {} });
  };

  // Play a playable param from where it is (from the start once it has
  // reached the end), now; pause it where it is. Before ready, on ready.
  CadyamViz.prototype._whenReady = function (fn) {
    if (this._ready) fn();
    else this.addEventListener('viz:ready', fn, { once: true });
  };
  CadyamViz.prototype.play = function (name) {
    var self = this;
    this._whenReady(function () { self._send({ type: 'play', name: name }); });
  };
  CadyamViz.prototype.pause = function (name) {
    var self = this;
    this._whenReady(function () { self._send({ type: 'pause', name: name }); });
  };
  // How long (ms) an autoplay of `name` (null: of any param) waits after
  // its state has drawn: the time the page's countdown takes.
  CadyamViz.prototype.setLead = function (name, ms) {
    (this._leads || (this._leads = {}))[name == null ? '*' : name] = ms;
    if (this._ready) this._send({ type: 'lead', name: name, ms: ms });
  };

  Object.defineProperty(CadyamViz.prototype, 'state', {
    get: function () { return this._state; },
  });

  customElements.define('cadyam-viz', CadyamViz);

  // The page is ready to capture once every chart on it has drawn — the
  // same signal each chart's own frame gives. A page that decides that
  // itself says so with <html data-ready="manual">.
  // Under a hold, a chart with a playable param must also have stopped at
  // it, and the page's own animations (a slide's fade, a pulsing button)
  // are jumped to their end so they can't land on a different frame.
  function pageReady() {
    if (document.documentElement.dataset.ready === 'manual') return;
    var all = document.querySelectorAll('cadyam-viz');
    for (var i = 0; i < all.length; i++) {
      if (!all[i]._ready) return;
      if (HOLD != null && !all[i]._held && Hold.playable(all[i].paramSpecs)) return;
    }
    if (HOLD != null) settleAnimations();
    window.__codeyamReady = true;
  }
  function settleAnimations() {
    if (!document.getAnimations) return;
    document.getAnimations().forEach(function (a) {
      try { a.finish(); } catch (e) { a.pause(); a.currentTime = 0; }
    });
  }
})();

/* CadyamVizScale — the pure arithmetic <cadyam-viz-timeline> draws with:
 * round tick values over a range, and a value as the timeline prints it.
 * No page needed, so node's tests read it alone. Shipped in cadyam-viz.js,
 * ahead of the timeline.
 */
(function (root) {
  'use strict';
  if (root.CadyamVizScale) return;

  // Round ticks inside [min, max]: a step of 1, 2, 5 or 10 times a power of
  // ten giving at most 6 intervals. An empty span is the one tick `min`.
  function niceTicks(min, max) {
    var span = max - min;
    if (!(span > 0)) return [min];
    var raw = span / 5, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = mag;
    [1, 2, 5, 10].some(function (m) { step = m * mag; return span / step <= 6; });
    var out = [];
    for (var t = Math.ceil(min / step) * step; t <= max + 1e-9; t += step) out.push(+t.toFixed(10));
    return out;
  }

  // `v` as text: '—' when missing; with format 'clock', hours as "5:40 pm";
  // with a step, rounded to it (and to its decimal places); otherwise to
  // two places.
  function formatValue(v, opts) {
    if (v == null || isNaN(v)) return '—';
    opts = opts || {};
    if (opts.format === 'clock') {
      var hh = Math.floor(v) % 24, mm = Math.round((v - Math.floor(v)) * 60);
      if (mm === 60) { hh = (hh + 1) % 24; mm = 0; }
      return ((hh % 12) || 12) + ':' + (mm < 10 ? '0' : '') + mm + (hh < 12 ? ' am' : ' pm');
    }
    var step = +opts.step;
    if (step > 0) {
      var places = Math.max(0, Math.min(6, -Math.floor(Math.log10(step) + 1e-9)));
      return String(+(Math.round(v / step) * step).toFixed(places));
    }
    return sigFigs(v, 3);
  }

  // `v` to `n` significant figures, without float noise: 3.14159 → "3.14",
  // 0.000123456 → "0.000123". A value with at least `n` whole digits rounds
  // to a whole number (2012.4 → "2012"), never to 2010.
  function sigFigs(v, n) {
    if (v == null || !isFinite(v)) return '—';
    if (v === 0) return '0';
    if (Math.abs(v) >= Math.pow(10, n - 1)) return String(Math.round(v));
    return String(+v.toPrecision(n));
  }

  // Steps a clock (hours) steps by, smallest first.
  var CLOCK_STEPS = [1, 2, 3, 4, 6, 12];

  // Ticks inside [min, max] whose labels don't collide at `opts.width` px:
  // the finest round step whose labels (about `opts.charPx` per character,
  // `opts.gap` apart; written by `opts.label`, else `formatValue`) fit, at
  // most `opts.most` of them. With format 'clock'
  // the steps are whole hours (1, 2, 3, 4, 6, 12) on the clock's own marks.
  // Without a width, the six-interval round ticks of `niceTicks`.
  function fitTicks(min, max, opts) {
    opts = opts || {};
    var span = max - min, clock = opts.format === 'clock';
    if (!(span > 0)) return [min];
    if (!(opts.width > 0) && !clock) return niceTicks(min, max);
    var width = opts.width > 0 ? opts.width : 480, charPx = opts.charPx || 6.5;
    var gap = opts.gap == null ? 14 : opts.gap, most = opts.most || (clock ? 8 : 7);
    var steps = clock ? CLOCK_STEPS.slice() : roundSteps(span);
    var label = opts.label || function (t) { return formatValue(t, opts); };
    var last = null;
    for (var i = 0; i < steps.length; i++) {
      var ticks = stepTicks(min, max, steps[i]);
      if (ticks.length < 2) return last || ticks;
      last = ticks;
      if (ticks.length - 1 > most) continue;
      var widest = 0;
      ticks.forEach(function (t) { widest = Math.max(widest, label(t).length * charPx); });
      if (width * steps[i] / span >= widest + gap) return ticks;
    }
    return last || [min];
  }

  // Round steps (1, 2, 5 × 10^k) from a hundredth of `span` up to all of it.
  function roundSteps(span) {
    var out = [], mag = Math.pow(10, Math.floor(Math.log10(span / 100)));
    for (; mag <= span * 10; mag *= 10) [1, 2, 5].forEach(function (m) { if (m * mag <= span) out.push(m * mag); });
    return out;
  }

  // Multiples of `step` inside [min, max].
  function stepTicks(min, max, step) {
    var out = [];
    for (var k = Math.ceil(min / step - 1e-9); k * step <= max + 1e-9; k++) out.push(+(k * step).toFixed(10));
    return out;
  }

  root.CadyamVizScale = { niceTicks: niceTicks, fitTicks: fitTicks, formatValue: formatValue, sigFigs: sigFigs };
})(typeof window !== 'undefined' ? window : globalThis);

/* <cadyam-viz-timeline> — the standard scrubber for a playable param.
 *
 *   <cadyam-viz-timeline for="viz" param="year" countdown="3"></cadyam-viz-timeline>
 *
 * ▶/❚❚, a slider that follows the playback, ticks, the value, and before an
 * autoplay a ring filling round ▶ with "plays in 3…". Dragging holds the
 * value; ▶ plays from it. Its arrow keys stay inside it. Attributes: for
 * (the <cadyam-viz> id; the nearest one otherwise), param, countdown
 * (seconds; 0 for none), label ("Play the years"), ticks ("2000,2010,2020";
 * without it, the finest round ticks whose labels fit the slider's width),
 * min / max (narrow the slider inside the param's range), format ("clock"
 * for hours as 5:40 pm), hint (shown once playing). `.format = fn` formats
 * values. Parts: play, ring, range, ticks, value, cue. A param that isn't
 * playable gets no timeline: it stays hidden.
 *
 * Shipped in cadyam-viz.js after <cadyam-viz> and CadyamVizScale (its
 * ticks and value formatting).
 */
(function () {
  'use strict';
  if (!window.customElements || customElements.get('cadyam-viz-timeline')) return;
  var Scale = window.CadyamVizScale;

  var TIMELINE_CSS =
    ':host{display:block;font-family:var(--viz-font,inherit);color:var(--viz-ink,currentColor)}' +
    ':host([hidden]){display:none}' +
    '.row{display:flex;align-items:center;gap:.9em}' +
    '.btn{position:relative;flex:none;width:2.8em;height:2.8em}' +
    'button{width:100%;height:100%;border-radius:50%;border:0;padding:0;cursor:pointer;font:inherit;font-size:1em;' +
    'background:var(--viz-ink,#14213d);color:var(--viz-bg,#fff)}' +
    'button:disabled{opacity:.4;cursor:default}' +
    'button:focus-visible,input:focus-visible{outline:3px solid var(--viz-accent,#0e8a7e);outline-offset:3px}' +
    'svg{position:absolute;inset:-5px;width:calc(100% + 10px);height:calc(100% + 10px);transform:rotate(-90deg);pointer-events:none}' +
    'circle{fill:none;stroke:var(--viz-accent,#0e8a7e);stroke-width:4;stroke-linecap:round;opacity:0}' +
    '.counting circle{opacity:1}' +
    '.track{flex:1;min-width:0}' +
    'input{width:100%;margin:0;height:1.4em;cursor:pointer;accent-color:var(--viz-ink,#14213d)}' +
    '.ticks{position:relative;height:1.2em;font-size:.75em;color:var(--viz-muted,#5c6470);margin:2px .55em 0}' +
    '.ticks span{position:absolute;transform:translateX(-50%);white-space:nowrap}' +
    'output{font-weight:700;font-size:2em;min-width:2.6em;text-align:right;font-variant-numeric:tabular-nums}' +
    '.cue{min-height:1.3em;margin-top:.6em;font-size:.9em;color:var(--viz-muted,#5c6470)}' +
    '.cue b{color:var(--viz-ink,#14213d)}';
  var RING = 2 * Math.PI * 23;

  function VizTimeline() {
    return Reflect.construct(HTMLElement, [], VizTimeline);
  }
  VizTimeline.prototype = Object.create(HTMLElement.prototype);
  VizTimeline.prototype.constructor = VizTimeline;
  Object.setPrototypeOf(VizTimeline, HTMLElement);
  VizTimeline.observedAttributes = ['for', 'param', 'countdown', 'ticks', 'label'];

  VizTimeline.prototype.connectedCallback = function () {
    if (!this._root) this._build();
    this._bind();
  };
  VizTimeline.prototype.disconnectedCallback = function () { this._unbind(); this._stopCountdown(); };
  VizTimeline.prototype.attributeChangedCallback = function (name, old, val) {
    if (!this._root || old === val) return;
    if (name === 'for' || name === 'param') { this._unbind(); this._bind(); }
    else if (name === 'countdown') this._sendLead();
    else if (name === 'ticks') this._drawTicks();
    else if (name === 'label') this._paint();
  };

  VizTimeline.prototype._build = function () {
    var root = this._root = this.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>' + TIMELINE_CSS + '</style>' +
      '<div class="row">' +
      '<div class="btn" part="play-wrap"><button part="play" type="button">▶</button>' +
      '<svg viewBox="0 0 50 50" part="ring" aria-hidden="true"><circle cx="25" cy="25" r="23"></circle></svg></div>' +
      '<div class="track"><input part="range" type="range"><div class="ticks" part="ticks" aria-hidden="true"></div></div>' +
      '<output part="value" aria-hidden="true"></output></div>' +
      '<div class="cue" part="cue" aria-live="polite"></div>';
    var self = this;
    this._btn = root.querySelector('button');
    this._wrap = root.querySelector('.btn');
    this._circle = root.querySelector('circle');
    this._range = root.querySelector('input');
    this._ticks = root.querySelector('.ticks');
    this._out = root.querySelector('output');
    this._cue = root.querySelector('.cue');
    this._circle.style.strokeDasharray = String(RING);
    this._circle.style.strokeDashoffset = String(RING);
    this._btn.disabled = true;
    this._range.disabled = true;
    this._cue.textContent = 'Loading…';
    this._btn.addEventListener('click', function () {
      var v = self._viz, p = self.getAttribute('param');
      if (!v || !p) return;
      if (self._playing) v.pause(p);
      else v.play(p);
    });
    this._range.addEventListener('pointerdown', function () { self._dragging = true; });
    var drop = function () { self._dragging = false; };
    this._range.addEventListener('pointerup', drop);
    this._range.addEventListener('change', drop);
    this._range.addEventListener('input', function () {
      var v = self._viz, p = self.getAttribute('param'), val = +self._range.value, o = {};
      if (!v || !p) return;
      o[p] = val;
      v.setParams(o);
      self._show(val);
    });
    // The slider's arrows, Home/End and Page keys are the slider's: a deck
    // listening for them on the window never hears them.
    this.addEventListener('keydown', function (e) {
      if (/^(Arrow|Page|Home$|End$)/.test(e.key) || ((e.key === ' ' || e.key === 'Enter') && e.composedPath()[0] === self._btn)) {
        e.stopPropagation();
      }
    });
  };

  VizTimeline.prototype._findViz = function () {
    var id = this.getAttribute('for');
    if (id) return document.getElementById(id);
    var up = this.closest && this.closest('cadyam-viz');
    return up || document.querySelector('cadyam-viz');
  };

  VizTimeline.prototype._bind = function () {
    var self = this, viz = this._findViz();
    if (!viz) {
      // The chart may come later in the page.
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { if (self.isConnected && !self._viz) self._bind(); }, { once: true });
      return;
    }
    this._viz = viz;
    this._onReady = function () { self._configure(); self._sendLead(); };
    this._onParam = function (e) { if (e.detail && e.detail.name === self.getAttribute('param')) self._follow(e.detail); };
    viz.addEventListener('viz:ready', this._onReady);
    viz.addEventListener('viz:param', this._onParam);
    if (viz._ready) {
      this._onReady();
      var st = viz.paramState && viz.paramState[this.getAttribute('param')];
      if (st) this._follow(st);
    }
  };
  VizTimeline.prototype._unbind = function () {
    if (!this._viz) return;
    this._viz.removeEventListener('viz:ready', this._onReady);
    this._viz.removeEventListener('viz:param', this._onParam);
    this._viz = null;
  };

  VizTimeline.prototype._sendLead = function () {
    var v = this._viz, p = this.getAttribute('param');
    if (!v || !p || !v.setLead || !this.hasAttribute('countdown')) return;
    v.setLead(p, Math.max(0, parseFloat(this.getAttribute('countdown')) || 0) * 1000);
  };

  // The param's spec, from the chart's ready: range, ticks; hidden when the
  // module doesn't declare it playable.
  VizTimeline.prototype._configure = function () {
    var v = this._viz, spec = v && v.paramSpecs && v.paramSpecs[this.getAttribute('param')];
    if (!v || !v._ready) return;
    if (!spec || typeof spec !== 'object' || !spec.play) { this.hidden = true; return; }
    this.hidden = false;
    this._spec = spec;
    var num = function (a, d) { var v = parseFloat(a); return isNaN(v) ? d : v; };
    var min = num(this.getAttribute('min'), spec.min != null ? +spec.min : 0);
    var max = num(this.getAttribute('max'), spec.max != null ? +spec.max : 1);
    var r = this._range;
    r.min = String(min); r.max = String(max); r.step = String(spec.step != null ? spec.step : 'any');
    r.disabled = false;
    this._btn.disabled = false;
    if (this._cue.textContent === 'Loading…') this._cue.textContent = '';
    this._min = min; this._max = max;
    this._drawTicks();
    if (this._value == null) this._show(spec.value != null ? +spec.value : min);
    this._paint();
  };

  // The ticks under the slider: the `ticks` attribute's, else the finest
  // round ones whose labels fit the slider's width (whole hours on a
  // clock), measured with the labels as printed. Re-picked on a resize.
  VizTimeline.prototype._drawTicks = function () {
    var min = this._min, max = this._max, box = this._ticks, self = this;
    if (min == null) return;
    var at = this.getAttribute('ticks'), ticks;
    if (at) ticks = at.split(',').map(Number).filter(function (n) { return !isNaN(n); });
    else {
      var px = parseFloat(getComputedStyle(box).fontSize) || 12;
      ticks = Scale.fitTicks(min, max, { width: box.clientWidth, charPx: px * 0.56,
        format: this.getAttribute('format'), label: function (t) { return self._fmt(t); } });
    }
    box.innerHTML = '';
    ticks.forEach(function (t) {
      var s = document.createElement('span');
      s.textContent = self._fmt(t);
      s.style.left = ((t - min) / ((max - min) || 1) * 100) + '%';
      box.appendChild(s);
    });
    if (!this._resize && window.ResizeObserver) {
      var w = box.clientWidth;
      this._resize = new ResizeObserver(function () {
        if (box.clientWidth === w) return;
        w = box.clientWidth;
        if (!self.getAttribute('ticks')) self._drawTicks();
      });
      this._resize.observe(box);
    }
  };

  // A value as the timeline prints it: the page's `.format`, else
  // CadyamVizScale.formatValue with the format attribute and the param's step.
  VizTimeline.prototype._fmt = function (v) {
    if (v != null && !isNaN(v) && typeof this.format === 'function') return String(this.format(v));
    return Scale.formatValue(v, { format: this.getAttribute('format'), step: this._spec && this._spec.step });
  };

  VizTimeline.prototype._show = function (v) {
    this._value = v;
    if (v == null) return;
    if (!this._dragging) this._range.value = String(v);
    var text = this._fmt(v);
    this._out.textContent = text;
    this._range.setAttribute('aria-valuetext', text);
  };

  VizTimeline.prototype._paint = function () {
    var label = this.getAttribute('label') || ('Play ' + (this.getAttribute('param') || ''));
    this._btn.textContent = this._playing ? '❚❚' : '▶';
    this._btn.setAttribute('aria-label', this._playing ? 'Pause' : label);
    this._range.setAttribute('aria-label', this.getAttribute('param') || 'Value');
  };

  // Where the chart's playback is, as it changes.
  VizTimeline.prototype._follow = function (d) {
    if (d.value != null) this._show(+d.value);
    var was = this._playing;
    this._playing = !!d.playing;
    this._paint();
    if (d.startsIn > 0) { if (d.held) this._holdCountdown(d); else this._countdown(d); return; }
    if (this._counting) this._stopCountdown();
    var hint = this.getAttribute('hint');
    if (this._playing && !was && hint) this._cue.textContent = hint;
    else if (!this._playing && d.by === 'state') this._cue.textContent = '';
  };

  // The heads-up before an autoplay: the ring fills round ▶ and the cue
  // counts the seconds down. ▶ starts it now; the slider cancels it.
  VizTimeline.prototype._countdown = function (d) {
    var self = this, ms = d.startsIn, t0 = performance.now();
    this._stopCountdown();
    this._counting = true;
    this._countMs = ms;
    this._wrap.classList.add('counting');
    var c = this._circle;
    c.style.transition = 'none';
    c.style.strokeDashoffset = String(RING);
    c.getBoundingClientRect();
    c.style.transition = 'stroke-dashoffset ' + ms + 'ms linear';
    c.style.strokeDashoffset = '0';
    var span = d.from != null && d.to != null ? '<b>' + this._fmt(d.from) + ' → ' + this._fmt(d.to) + '</b> ' : '';
    var tick = function () {
      var left = ms - (performance.now() - t0);
      self._cue.innerHTML = 'Plays ' + span + 'in ' + Math.max(1, Math.ceil(left / 1000)) + '… · press ▶ to start now';
    };
    tick();
    this._cueTimer = setInterval(tick, 200);
  };
  // The chart's playback clock stopped (a capture's `hold=<ms>`) with the
  // countdown `d.startsIn` ms from its end: the ring and the cue stand
  // still at that instant instead of running on the page's own clock.
  VizTimeline.prototype._holdCountdown = function (d) {
    var total = this._countMs || (parseFloat(this.getAttribute('countdown')) || 0) * 1000;
    var at = window.CadyamVizHold.heldCountdown(total, d.startsIn, RING);
    var span = d.from != null && d.to != null ? '<b>' + this._fmt(d.from) + ' → ' + this._fmt(d.to) + '</b> ' : '';
    if (this._cueTimer) clearInterval(this._cueTimer);
    this._cueTimer = 0;
    this._counting = true;
    this._wrap.classList.add('counting');
    this._circle.style.transition = 'none';
    this._circle.style.strokeDashoffset = String(at.offset);
    this._cue.innerHTML = 'Plays ' + span + 'in ' + at.seconds + '… · press ▶ to start now';
  };
  VizTimeline.prototype._stopCountdown = function () {
    if (this._cueTimer) clearInterval(this._cueTimer);
    this._cueTimer = 0;
    if (!this._counting) return;
    this._counting = false;
    this._wrap.classList.remove('counting');
    this._circle.style.transition = 'none';
    this._circle.style.strokeDashoffset = String(RING);
    this._cue.textContent = '';
  };

  customElements.define('cadyam-viz-timeline', VizTimeline);
})();
