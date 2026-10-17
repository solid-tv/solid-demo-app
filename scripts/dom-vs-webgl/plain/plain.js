// Plain HTML/CSS version of the demo app's TMDB rows screen, with the same
// probe as src/domab/probe.ts: startup milestones, rAF frame times during the
// same scripted key presses, and one `DOMAB {json}` console line (arm
// "plain"). ES5 only: it runs as written on Chrome 38.
(function () {
  'use strict';
  var perf = window.performance;
  var now = function () { return perf.now(); };
  var r1 = function (x) { return Math.round(x * 10) / 10; };
  var params = {};
  location.search.replace(/[?&]([^=&]+)=([^&]*)/g, function (_, k, v) { params[k] = decodeURIComponent(v); });
  var RUN = params.ab || 'plain';
  var KEY_GAP_MS = Number(params.keyGap || 400);
  var SETTLE_MS = Number(params.settle || 3000);
  var NAV = params.nav !== 'false';
  var API = params.apiBase || '/tmdb';
  var IMG = params.imgBase || '/img/';
  var BOUNDS_MARGIN = 475; // SolidTV's boundsMargin in the demo app
  var marks = {};
  function mark(n) { if (marks[n] === undefined) marks[n] = r1(now()); }
  mark('bundleRunning');

  var app = document.getElementById('app');
  var scale = window.innerHeight / 1080;
  app.style.webkitTransform = app.style.transform = 'scale(' + scale + ')';

  // ── Frames ──
  var frames = [];
  function tick() {
    frames.push(now());
    if (!startupDone) queueCheck();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // ── Data (the same requests, in the same order, as src/api/tmdbData.ts) ──
  var apiPending = 0;
  var apiDone = 0;
  function get(path, cb) {
    apiPending++;
    var x = new XMLHttpRequest();
    x.open('GET', API + path, true);
    x.onload = x.onerror = function () {
      apiPending--;
      apiDone++;
      marks.lastApiResponse = r1(now());
      var data = null;
      try { data = JSON.parse(x.responseText); } catch (e) {}
      cb(data);
    };
    x.send();
  }
  var ROWS = [
    { title: 'Popular Movies', type: 'Poster', path: '/movie/popular' },
    { title: 'Best Western movies', type: 'Hero', genre: '37' },
    { title: 'Best Comedy movies', type: 'PosterTitle', genre: '35' },
    { title: 'Popular TV shows', type: 'PosterTitle', path: '/tv/popular' },
    { title: 'Best Adventure and Action movies', type: 'Hero', genre: '' },
    { title: 'Best Animations', type: 'PosterTitle', genre: '16' },
    { title: 'Best TV Movie Movies', type: 'PosterTitle', genre: '10770' },
    { title: 'Best Science Fiction movies', type: 'Hero', genre: '878' },
    { title: 'Best War Movies', type: 'PosterTitle', genre: '10752' }
  ];
  // Items each row puts in the DOM: about what SolidTV's rows keep mounted.
  var POSTERS_PER_ROW = 11;
  var HEROES_PER_ROW = 3;

  var column = document.getElementById('column');
  var rowEls = [];
  var rowItems = [];
  var rowSel = [];
  var focusRow = 0;
  var imgs = []; // { el, src, loaded }

  function tiles(results, n) {
    var out = [];
    for (var i = 0; i < results.length && out.length < n; i++) {
      var it = results[i];
      if (it.adult) continue;
      out.push({
        src: it.poster_path ? IMG + 'w185' + it.poster_path : 'assets/fallback.png',
        backdrop: it.backdrop_path ? IMG + 'w1280' + it.backdrop_path : '',
        title: it.title || it.name || '',
        overview: it.overview || ''
      });
    }
    return out;
  }

  function lazyImg(parent, src) {
    var el = document.createElement('img');
    el.alt = '';
    var rec = { el: el, src: src, set: false, loaded: false };
    el.onload = el.onerror = function () { rec.loaded = true; rec.loadedAt = now(); };
    parent.appendChild(el);
    imgs.push(rec);
    if (src.indexOf(IMG) === 0) mark('firstPosterNode');
    return rec;
  }

  function buildRow(index, items) {
    var def = ROWS[index];
    var row = rowEls[index];
    var strip = document.createElement('div');
    strip.className = 'strip';
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var t;
      if (def.type === 'Hero') {
        t = document.createElement('div');
        t.className = 'hero';
        lazyImg(t, it.backdrop);
        var shade = document.createElement('div');
        shade.className = 'shade';
        t.appendChild(shade);
        var info = document.createElement('div');
        info.className = 'info';
        lazyImg(info, it.src);
        var h3 = document.createElement('h3');
        h3.appendChild(document.createTextNode(it.title));
        info.appendChild(h3);
        var p = document.createElement('p');
        p.appendChild(document.createTextNode(it.overview));
        info.appendChild(p);
        t.appendChild(info);
      } else {
        t = document.createElement('div');
        t.className = 'tile';
        var box = document.createElement('div');
        box.className = 'img';
        lazyImg(box, it.src);
        t.appendChild(box);
        if (def.type === 'PosterTitle') {
          var tt = document.createElement('div');
          tt.className = 'title';
          tt.appendChild(document.createTextNode(it.title));
          t.appendChild(tt);
        }
      }
      strip.appendChild(t);
    }
    row.appendChild(strip);
    rowItems[index] = items;
    rowSel[index] = 0;
    if (index === 0) {
      setFocus(true);
    }
    updateLazy();
  }

  for (var i = 0; i < ROWS.length; i++) {
    var row = document.createElement('section');
    row.className = 'row' + (ROWS[i].type === 'Hero' ? ' hero-row' : '');
    row.style.height = (ROWS[i].type === 'Hero' ? 720 : ROWS[i].type === 'Poster' ? 328 : 400) + 'px';
    var h2 = document.createElement('h2');
    h2.appendChild(document.createTextNode(ROWS[i].title));
    if (ROWS[i].type !== 'Hero') row.appendChild(h2);
    column.appendChild(row);
    rowEls.push(row);
  }

  get('/configuration', function () {
    get('/movie/popular', function (d) { buildRow(0, tiles((d && d.results) || [], POSTERS_PER_ROW)); });
    get('/genre/movie/list', function () {
      for (var r = 0; r < ROWS.length; r++) {
        if (ROWS[r].genre === undefined) continue;
        (function (r) {
          get('/discover/movie?with_genres=' + ROWS[r].genre, function (d) {
            buildRow(r, tiles((d && d.results) || [], ROWS[r].type === 'Hero' ? HEROES_PER_ROW : POSTERS_PER_ROW));
          });
        })(r);
      }
    });
    get('/tv/popular', function (d) { buildRow(3, tiles((d && d.results) || [], POSTERS_PER_ROW)); });
  });

  // ── Images load when within the viewport plus SolidTV's bounds margin ──
  function inBounds(el, margin) {
    var r = el.getBoundingClientRect();
    var m = margin * scale;
    return r.right > -m && r.left < window.innerWidth + m && r.bottom > -m && r.top < window.innerHeight + m && r.width > 0;
  }
  function updateLazy() {
    for (var i = 0; i < imgs.length; i++) {
      var rec = imgs[i];
      if (!rec.set && inBounds(rec.el.parentNode, BOUNDS_MARGIN)) {
        rec.set = true;
        rec.el.src = rec.src;
      }
    }
  }

  // ── Focus, scrolling, content block, background ──
  var bgs = [document.getElementById('bg1'), document.getElementById('bg2')];
  var bgActive = -1;
  var bgTimer = null;
  var heroTimer = null;
  var firstFocus = true;
  var cbTitle = document.getElementById('cb-title');
  var cbDesc = document.getElementById('cb-desc');
  var contentEl = document.getElementById('content');
  var logoEl = document.getElementById('logo');

  function setText(el, s) {
    if (el.firstChild) el.firstChild.nodeValue = s;
    else el.appendChild(document.createTextNode(s));
  }
  function setBackground(src) {
    if (!src) return;
    var next = bgs[(bgActive + 1) % 2];
    next.src = src;
    next.className = 'on';
    if (bgActive >= 0) bgs[bgActive].className = '';
    bgActive = (bgActive + 1) % 2;
  }
  function setHero(item) {
    setText(cbTitle, item.title);
    setText(cbDesc, item.overview);
  }
  function translate(el, x, y) {
    var v = 'translate3d(' + x + 'px,' + y + 'px,0)';
    el.style.webkitTransform = v;
    el.style.transform = v;
  }
  function rowOffset(index) {
    var y = 0;
    for (var i = 0; i < index; i++) y += rowEls[i].offsetHeight + 40;
    return y;
  }
  function setFocus(rowChanged) {
    var prev = document.querySelectorAll('.focus');
    for (var i = 0; i < prev.length; i++) prev[i].className = prev[i].className.replace(' focus', '');
    var strip = rowEls[focusRow].lastChild;
    if (!strip || !strip.children) return;
    var sel = rowSel[focusRow];
    var el = strip.children[sel];
    if (!el) return;
    el.className += ' focus';
    var isHero = ROWS[focusRow].type === 'Hero';
    translate(strip, -sel * (isHero ? 1360 : 205), 0);
    if (rowChanged) {
      translate(column, 0, -rowOffset(focusRow));
      var top = focusRow === 0;
      contentEl.style.opacity = top ? '1' : '0';
      translate(contentEl, 0, top ? 300 : 200);
      logoEl.style.opacity = top ? '1' : '0';
      translate(logoEl, 0, top ? 80 : 0);
    }
    var item = rowItems[focusRow][sel];
    if (firstFocus) {
      firstFocus = false;
      setBackground(item.backdrop);
      setHero(item);
    } else {
      clearTimeout(bgTimer);
      clearTimeout(heroTimer);
      bgTimer = setTimeout(function () { setBackground(item.backdrop); }, 800);
      heroTimer = setTimeout(function () { setHero(item); }, 600);
    }
    setTimeout(updateLazy, 350);
  }

  var KEYS = { 37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down', ArrowLeft: 'Left', ArrowUp: 'Up', ArrowRight: 'Right', ArrowDown: 'Down', Left: 'Left', Up: 'Up', Right: 'Right', Down: 'Down' };
  document.addEventListener('keydown', function (e) {
    var k = KEYS[e.key] || KEYS[e.keyCode];
    if (!k || !rowItems[focusRow]) return;
    if (k === 'Right' && rowSel[focusRow] < rowItems[focusRow].length - 1) { rowSel[focusRow]++; setFocus(false); }
    else if (k === 'Left' && rowSel[focusRow] > 0) { rowSel[focusRow]--; setFocus(false); }
    else if (k === 'Down' && focusRow < ROWS.length - 1 && rowItems[focusRow + 1]) { focusRow++; setFocus(true); }
    else if (k === 'Up' && focusRow > 0) { focusRow--; setFocus(true); }
  });

  // ── Startup ──
  var startupDone = false;
  var checkQueued = false;
  var lastN = -1;
  var allLoadedSince = null;
  var allLoadedSinceN = 0;
  var startup = {};
  function queueCheck() {
    if (checkQueued) return;
    checkQueued = true;
    setTimeout(check, 0);
  }
  function viewportImages() {
    var out = [];
    for (var i = 0; i < imgs.length; i++) {
      var rec = imgs[i];
      if (rec.src.indexOf(IMG) !== 0) continue;
      var host = rec.el.parentNode;
      if (window.getComputedStyle(host.className === 'info' ? host : rec.el).opacity === '0') continue;
      if (inBounds(host, 0)) out.push(rec);
    }
    return out;
  }
  function check() {
    checkQueued = false;
    if (startupDone) return;
    var t = now();
    if (marks.firstPosterNode !== undefined && marks.firstContentFrame === undefined) marks.firstContentFrame = r1(t);
    if (marks.firstPosterNode === undefined) return;
    var v = viewportImages();
    var pending = 0;
    for (var i = 0; i < v.length; i++) if (!v[i].loaded) pending++;
    if (v.length > 0 && pending === 0) {
      if (marks.imagesComplete === undefined) marks.imagesComplete = r1(t);
      if (allLoadedSince === null || v.length !== allLoadedSinceN) { allLoadedSince = t; allLoadedSinceN = v.length; }
    } else {
      allLoadedSince = null;
    }
    var stable = v.length === lastN && apiPending === 0 && apiDone > 0;
    lastN = v.length;
    if (v.length > 0 && pending === 0 && stable) {
      marks.visuallyComplete = r1(t);
      if (allLoadedSince !== null) marks.screenComplete = r1(allLoadedSince);
      finish('complete', v.length);
    } else if (t - marks.firstPosterNode > 30000) {
      finish('timeout', v.length);
    }
  }
  function heap() {
    var m = perf.memory;
    return m ? { usedMB: r1(m.usedJSHeapSize / 1e6), totalMB: r1(m.totalJSHeapSize / 1e6), limitMB: r1(m.jsHeapSizeLimit / 1e6) } : null;
  }
  function finish(by, n) {
    startupDone = true;
    startup.stoppedBy = by;
    startup.apiRequests = apiDone;
    startup.apiPending = apiPending;
    startup.viewportImages = { n: n, loaded: n, failed: 0, pending: 0 };
    startup.domElementsAtComplete = document.getElementsByTagName('*').length;
    startup.heapAtComplete = heap();
    console.log('DOMAB_READY ' + by);
    setTimeout(function () {
      settledScreen();
      if (NAV) runNavigation();
      else report();
    }, SETTLE_MS);
  }
  // As in the probe: the settled first screen's images, their last load, and
  // the end of the first frame that started after it.
  function settledScreen() {
    var v = viewportImages();
    var last = 0;
    var pending = 0;
    for (var i = 0; i < v.length; i++) {
      if (!v[i].loaded) pending++;
      last = Math.max(last, v[i].loadedAt || 0);
    }
    startup.settled = { images: { n: v.length, loaded: v.length - pending, failed: 0, pending: pending }, lastImageLoad: r1(last) };
    if (pending === 0 && v.length > 0) {
      for (var k = 0; k < frames.length - 1; k++) {
        if (frames[k] >= last) { marks.settledScreenComplete = r1(frames[k + 1]); break; }
      }
    }
  }

  // ── Navigation (the probe's sequence) ──
  var presses = [];
  var navStart = 0;
  var navEnd = 0;
  function press(key) {
    var codes = { ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 };
    var event = document.createEvent('Event');
    event.initEvent('keydown', true, true);
    Object.defineProperty(event, 'key', { value: key, enumerable: true, configurable: true });
    Object.defineProperty(event, 'code', { value: key, enumerable: true, configurable: true });
    Object.defineProperty(event, 'keyCode', { value: codes[key], enumerable: true, configurable: true });
    var t0 = now();
    document.dispatchEvent(event);
    var sample = { key: key.replace('Arrow', ''), at: r1(t0), handlerMs: r1(now() - t0), taskMs: 0 };
    presses.push(sample);
    Promise.resolve().then(function () { sample.taskMs = r1(now() - t0); });
  }
  function runNavigation() {
    var seq = [];
    for (var r = 0; r < 8; r++) seq.push('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown');
    for (var u = 0; u < 8; u++) seq.push('ArrowUp');
    var i = 0;
    console.log('DOMAB_NAV start');
    navStart = now();
    (function next() {
      if (i >= seq.length) {
        setTimeout(function () { navEnd = now(); report(); }, 1000);
        return;
      }
      press(seq[i++]);
      setTimeout(next, KEY_GAP_MS);
    })();
  }

  // ── Stats and report (same shape as the probe's) ──
  function pct(s, p) { return s.length ? r1(s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]) : null; }
  function frameStats(a, b) {
    var ts = [];
    for (var i = 0; i < frames.length; i++) if (frames[i] >= a && frames[i] < b) ts.push(frames[i]);
    if (ts.length < 2) return null;
    var iv = [];
    for (i = 1; i < ts.length; i++) iv.push(ts[i] - ts[i - 1]);
    var span = ts[ts.length - 1] - ts[0];
    var minFps = Infinity;
    var j = 0;
    for (i = 0; i < ts.length; i++) {
      if (ts[i] + 1000 > b) break;
      while (j < ts.length && ts[j] < ts[i] + 1000) j++;
      minFps = Math.min(minFps, j - i);
    }
    var sorted = iv.slice().sort(function (x, y) { return x - y; });
    var jank = 0, over33 = 0, over50 = 0;
    for (i = 0; i < iv.length; i++) {
      if (iv[i] > 16.7) jank += iv[i] - 16.7;
      if (iv[i] > 33.4) over33++;
      if (iv[i] > 50) over50++;
    }
    return {
      frames: iv.length, spanMs: r1(span), avgFps: r1(iv.length * 1000 / span), minFps1s: minFps === Infinity ? null : minFps,
      p50: pct(sorted, 0.5), p90: pct(sorted, 0.9), p95: pct(sorted, 0.95), p99: pct(sorted, 0.99), max: r1(sorted[sorted.length - 1]),
      over33: over33, over50: over50, jankMs: r1(jank), intervals: iv.map(r1)
    };
  }
  function median(xs) {
    var s = xs.slice().sort(function (x, y) { return x - y; });
    if (!s.length) return null;
    return r1(s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2);
  }
  function report() {
    var tm = perf.timing;
    var rel = function (v) { return v > 0 ? v - tm.navigationStart : null; };
    var hs = presses.map(function (p) { return p.handlerMs; });
    var ks = presses.map(function (p) { return p.taskMs; });
    var result = {
      run: RUN, arm: 'plain', url: location.pathname + location.search + location.hash, ua: navigator.userAgent,
      window: window.innerWidth + 'x' + window.innerHeight, dpr: window.devicePixelRatio,
      timing: { responseEnd: rel(tm.responseEnd), domContentLoaded: rel(tm.domContentLoadedEventEnd), load: rel(tm.loadEventEnd) },
      marks: marks, startup: startup, nav: navEnd > 0 ? frameStats(navStart, navEnd) : null,
      keys: { n: presses.length, handlerMedian: median(hs), handlerMax: hs.length ? Math.max.apply(null, hs) : null,
        taskMedian: median(ks), taskMax: ks.length ? Math.max.apply(null, ks) : null, samples: presses },
      end: { heap: heap(), domElements: document.getElementsByTagName('*').length, elementNodes: null,
        imageNodesCreated: imgs.length, textNodesCreated: null, texture: null }
    };
    window.__domab = result;
    console.log('DOMAB ' + JSON.stringify(result));
  }
})();
