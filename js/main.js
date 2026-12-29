(function () {
  'use strict';

  var LANGS = ['ro', 'ru', 'en'];
  var dict = window.I18N || {};

  // ---------- Language ----------
  // Each translatable node remembers its Romanian original so we can switch back.
  var textNodes = toArray(document.querySelectorAll('[data-i18n]'));
  var htmlNodes = toArray(document.querySelectorAll('[data-i18n-html]'));
  var attrNodes = toArray(document.querySelectorAll('[data-i18n-attr]'));

  textNodes.forEach(function (el) { el.dataset.ro = el.textContent; });
  htmlNodes.forEach(function (el) { el.dataset.roHtml = el.innerHTML; });
  attrNodes.forEach(function (el) {
    parseAttrSpec(el).forEach(function (pair) {
      el.setAttribute('data-ro-' + pair.attr, el.getAttribute(pair.attr) || '');
    });
  });

  function parseAttrSpec(el) {
    // data-i18n-attr="alt:img.hero;title:loc.map"
    return el.dataset.i18nAttr.split(';').map(function (s) {
      var i = s.indexOf(':');
      return { attr: s.slice(0, i).trim(), key: s.slice(i + 1).trim() };
    });
  }

  function t(lang, key, fallback) {
    if (lang === 'ro') return fallback;
    var table = dict[lang] || {};
    return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : fallback;
  }

  function setLang(lang) {
    if (LANGS.indexOf(lang) === -1) lang = 'ro';

    textNodes.forEach(function (el) { el.textContent = t(lang, el.dataset.i18n, el.dataset.ro); });
    htmlNodes.forEach(function (el) { el.innerHTML = t(lang, el.dataset.i18nHtml, el.dataset.roHtml); });
    attrNodes.forEach(function (el) {
      parseAttrSpec(el).forEach(function (pair) {
        el.setAttribute(pair.attr, t(lang, pair.key, el.getAttribute('data-ro-' + pair.attr)));
      });
    });

    document.documentElement.lang = lang;
    toArray(document.querySelectorAll('[data-lang]')).forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
    });
    updateToggleLabel();
    renderTech();
    syncGalleryClones();
    try { localStorage.setItem('lang', lang); } catch (e) { /* private mode */ }
  }

  function detectLang() {
    var fromUrl = new URLSearchParams(location.search).get('lang');
    if (fromUrl && LANGS.indexOf(fromUrl) !== -1) return fromUrl;
    try {
      var saved = localStorage.getItem('lang');
      if (saved && LANGS.indexOf(saved) !== -1) return saved;
    } catch (e) { /* ignore */ }
    var prefs = navigator.languages || [navigator.language || ''];
    for (var i = 0; i < prefs.length; i++) {
      var code = String(prefs[i]).slice(0, 2).toLowerCase();
      if (LANGS.indexOf(code) !== -1) return code;
    }
    return 'ro';
  }

  toArray(document.querySelectorAll('[data-lang]')).forEach(function (b) {
    b.addEventListener('click', function () { setLang(b.dataset.lang); });
  });

  // ---------- Mobile menu ----------
  var header = document.getElementById('header');
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('site-nav');

  function updateToggleLabel() {
    if (!toggle) return;
    var open = header.classList.contains('is-open');
    var lang = document.documentElement.lang;
    var key = open ? 'a11y.menuClose' : 'a11y.menuOpen';
    var fallback = open ? 'Închide meniul' : 'Deschide meniul';
    toggle.setAttribute('aria-label', t(lang, key, fallback));
  }

  function setMenu(open) {
    header.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    updateToggleLabel();
  }

  if (toggle && nav) {
    toggle.addEventListener('click', function () { setMenu(!header.classList.contains('is-open')); });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
    document.addEventListener('click', function (e) { if (!header.contains(e.target)) setMenu(false); });
  }

  // ---------- Technique tiles ----------
  // Tapping a tile copies its hidden .tech-info into the shared detail panel.
  var tiles = toArray(document.querySelectorAll('.tech'));
  var detail = document.getElementById('tech-detail');
  var currentTile = tiles[0] || null;

  function renderTech() {
    if (!detail || !currentTile) return;
    var info = currentTile.parentNode.querySelector('.tech-info');
    var icon = currentTile.querySelector('use').getAttribute('href');
    detail.querySelector('use').setAttribute('href', icon);
    detail.querySelector('.tech-detail-body').innerHTML = info.innerHTML;
    tiles.forEach(function (tile) { tile.setAttribute('aria-pressed', String(tile === currentTile)); });
  }

  tiles.forEach(function (tile) {
    tile.addEventListener('click', function () {
      currentTile = tile;
      renderTech();
    });
  });

  // ---------- Gallery: endless carousels ----------
  // The photos are cloned once before and once after the real ones, so there is
  // always something to scroll into. Whenever scrolling comes to rest inside a
  // clone set, the track jumps by exactly one set width to the same photo among
  // the originals; the picture on screen does not change, so the jump is unseen.
  var reduceMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var hasScrollEnd = 'onscrollend' in window;
  var galleryLoops = toArray(document.querySelectorAll('.gallery')).map(makeLoop);

  function makeLoop(track) {
    var originals = toArray(track.children);
    if (originals.length < 2) return null;

    var synced = [];      // translated nodes: { from: original, to: [clones] }
    var firstAfter = null;
    var ready = false;
    var awake = false;
    var touching = false; // a finger is on the track
    var byTouch = false;  // the current scroll was started by a finger
    var pending = false;  // came to rest under a finger: check again on release
    var lastScroll = 0;
    var timer = null;

    function cloneSet() {
      var frag = document.createDocumentFragment();
      originals.forEach(function (li, i) {
        var c = li.cloneNode(true);
        c.setAttribute('aria-hidden', 'true');
        toArray(c.querySelectorAll('img')).forEach(function (img) { img.alt = ''; });
        var from = toArray(li.querySelectorAll('[data-i18n], [data-i18n-html]'));
        toArray(c.querySelectorAll('[data-i18n], [data-i18n-html]')).forEach(function (el, k) {
          if (!synced[i]) synced[i] = [];
          if (!synced[i][k]) synced[i][k] = { from: from[k], to: [] };
          synced[i][k].to.push(el);
        });
        // Clones are not translated on their own: they copy their original.
        toArray(c.querySelectorAll('*')).forEach(function (el) {
          el.removeAttribute('data-i18n');
          el.removeAttribute('data-i18n-html');
          el.removeAttribute('data-i18n-attr');
        });
        frag.appendChild(c);
      });
      return frag;
    }

    var after = cloneSet();
    firstAfter = after.firstChild;
    track.insertBefore(cloneSet(), originals[0]);
    track.appendChild(after);

    function sync() {
      synced.forEach(function (row) {
        row.forEach(function (pair) {
          pair.to.forEach(function (el) { el.innerHTML = pair.from.innerHTML; });
        });
      });
    }

    // Width of one full set, gap included. Measured, so it holds for the grid
    // and for the strip, whose photos all have their own width.
    function setWidth() {
      return firstAfter.getBoundingClientRect().left - originals[0].getBoundingClientRect().left;
    }

    // Bring the position back into the middle band of the track.
    function normalise() {
      var s = setWidth();
      if (!(s > 0)) return;
      if (!ready) { ready = true; track.scrollLeft = s; return; }
      var lo = s - track.clientWidth / 2;
      var x = track.scrollLeft;
      if (x < lo - 1) track.scrollLeft = x + s;
      else if (x > lo + s + 1) track.scrollLeft = x - s;
    }

    function settled() {
      if (touching) { pending = true; return; }
      pending = false;
      byTouch = false;
      normalise();
    }

    // Run settled() once no scroll event has arrived for a short while.
    function arm() {
      clearTimeout(timer);
      timer = setTimeout(function () {
        if (Date.now() - lastScroll < 120) arm();
        else settled();
      }, 140);
    }

    // After a jump the same photo must already be painted in the other copy,
    // so once the visitor starts using a carousel all its photos are loaded.
    function wake() {
      if (awake) return;
      awake = true;
      toArray(track.querySelectorAll('img')).forEach(function (img) {
        img.decoding = 'sync';
        img.loading = 'eager';
      });
    }

    track.addEventListener('scroll', function () {
      if (!ready) return;
      lastScroll = Date.now();
      var x = track.scrollLeft;
      if (!awake && Math.abs(x - setWidth()) > 4) wake();
      if (!hasScrollEnd) arm();
      // A long wheel or trackpad fling can outrun the clones before it rests.
      // Wheel deltas are relative, so jumping mid-scroll is safe there; a touch
      // scroll is left alone until it has settled.
      if (!byTouch) {
        var edge = track.clientWidth / 4;
        if (x < edge || x > track.scrollWidth - track.clientWidth - edge) normalise();
      }
    }, { passive: true });
    if (hasScrollEnd) track.addEventListener('scrollend', settled);

    track.addEventListener('touchstart', function () {
      // The finger has just stopped any momentum and has not moved yet.
      if (!touching) normalise();
      touching = true;
      byTouch = true;
      wake();
    }, { passive: true });
    function release(e) {
      if (e.touches && e.touches.length) return;
      touching = false;
      if (pending || !hasScrollEnd) arm();
    }
    track.addEventListener('touchend', release, { passive: true });
    track.addEventListener('touchcancel', release, { passive: true });

    window.addEventListener('resize', arm);
    window.addEventListener('load', arm);
    track.addEventListener('load', arm, true); // photos arriving

    normalise();

    return {
      track: track,
      sync: sync,
      step: function (dir) {
        wake();
        normalise();
        var size = track.classList.contains('strip')
          ? track.clientWidth * 0.7
          : originals[1].getBoundingClientRect().left - originals[0].getBoundingClientRect().left;
        track.scrollBy({ left: size * dir, behavior: reduceMotion && reduceMotion.matches ? 'auto' : 'smooth' });
      }
    };
  }

  // Called from setLang: clone captions follow their originals.
  function syncGalleryClones() {
    (galleryLoops || []).forEach(function (loop) { if (loop) loop.sync(); });
  }

  // Arrow buttons (desktop only). Each pair drives the carousel in its own section.
  toArray(document.querySelectorAll('[data-scroll]')).forEach(function (b) {
    var section = b.closest('section');
    var track = section && section.querySelector('.gallery');
    var loop = galleryLoops.filter(function (l) { return l && l.track === track; })[0];
    if (!loop) return;
    b.addEventListener('click', function () { loop.step(Number(b.dataset.scroll)); });
  });

  // ---------- Init ----------
  var initial = detectLang();
  if (initial !== 'ro') setLang(initial);
  else { updateToggleLabel(); renderTech(); }

  function toArray(list) { return Array.prototype.slice.call(list); }
})();
