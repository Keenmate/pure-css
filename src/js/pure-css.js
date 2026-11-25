/**
 * Pure CSS — shared foundation runtime namespace (window.pureCss)
 *
 * ONE global for the foundation layer. The app-shell engines (fit,
 * navbar-dropdown, sidebar-resize, container-breakpoint) and every downstream
 * framework hang their public handle, cross-component signals, and diagnostics
 * off this object instead of scattering `window.PaThing` globals.
 *
 * This is the FOUNDATION half of what used to be pure-admin.js. It installs the
 * parts that must exist exactly once — the event bus, the debug registry, the
 * viewport source, the OS colour-scheme source, capability-first device
 * classification, the overlay primitives, the open-menu registry, the
 * components registry + initAll, and the FOUNDATION config defaults
 * (mobileBreakpoint, typingDebounceDelay, tabletMinShortSide, fit,
 * containerBreakpoint — the ones the moved engines read).
 *
 * pure-admin.js (the admin facade) ADOPTS these buses by reference when it
 * loads on top, and layers the admin-only config defaults (transition, toast,
 * severity) onto the shared config. When pure-admin is absent (pure-css loaded
 * standalone) this runtime stands on its own.
 *
 * Load-order-safe by construction: this file, and every engine, opens with
 *
 *     var pc = (window.pureCss = window.pureCss || {});
 *
 * so the namespace exists no matter which script parses first.
 *
 * Surface:
 *   pureCss.events        on(topic,fn)->off / once / off / emit(topic,payload)
 *   pureCss.viewport      { width, height, orientation, breakpoint } live snapshot;
 *                         breakpoint = 'mobile'|'tablet'|'desktop' by width (layout);
 *                         emits 'viewport:resize' (rAF-throttled), 'viewport:orientation',
 *                         'viewport:breakpoint' (only when the bucket flips)
 *   pureCss.colorScheme   { mode: 'light'|'dark' } live OS preference; emits
 *                         'colorscheme:change'
 *   pureCss.device        { class: 'mobile'|'tablet'|'desktop', isTouchPrimary }
 *   pureCss.overlay       layer stack: open(el,opts)->handle / close(el) / isOpen / top /
 *                         closeGroup(name) / announce(); lockBodyScroll() -> release
 *                         (one lock shared with the web components) / isScrollLocked();
 *                         observeKeyboardInset(el). Speaks km-overlay-activate with
 *                         the web components (one open at a time across both)
 *   pureCss.config        shared UI-behavior baseline (foundation half)
 *   pureCss.components     per-component handles ({init, initAll, …}); initAll(scope)
 *   pureCss.menus          one open menu at a time: open(panel, trigger, opts) opens a
 *                         menu as an overlay layer in the 'menu' group and places it;
 *                         register/closeOthers bridge menus that aren't
 *   pureCss.debug          enable/disable/isEnabled/log/aspects
 */
(function () {
  'use strict';

  var pa = (window.pureCss = window.pureCss || {});
  pa.components = pa.components || {};

  // --- events: a tiny topic bus -----------------------------------------
  if (!pa.events) {
    var topics = {}; // { [topic]: Set<fn> }
    pa.events = {
      on: function (topic, fn) {
        (topics[topic] || (topics[topic] = new Set())).add(fn);
        return function off() { if (topics[topic]) topics[topic].delete(fn); };
      },
      once: function (topic, fn) {
        var off = pa.events.on(topic, function (payload) { off(); fn(payload); });
        return off;
      },
      off: function (topic, fn) { if (topics[topic]) topics[topic].delete(fn); },
      emit: function (topic, payload) {
        if (!topics[topic]) return;
        topics[topic].forEach(function (fn) {
          try { fn(payload); } catch (e) { pa.debug.log('events', 'listener threw for', topic, e); }
        });
      },
      // Introspection for the future debug console.
      topics: function () { return Object.keys(topics); },
      listenerCount: function (topic) { return topics[topic] ? topics[topic].size : 0; }
    };
  }

  // --- debug: per-aspect toggles + log --------------------------------------
  if (!pa.debug) {
    var enabled = {}; // { [aspect]: true }
    var known = {};   // every aspect name ever seen (for aspects())
    pa.debug = {
      enable: function (aspect) { enabled[aspect] = true; known[aspect] = true; },
      disable: function (aspect) { enabled[aspect] = false; },
      isEnabled: function (aspect) { known[aspect] = true; return enabled[aspect] === true; },
      log: function (aspect) {
        known[aspect] = true;
        if (enabled[aspect] !== true) return;
        var args = Array.prototype.slice.call(arguments, 1);
        console.log.apply(console, ['[pc:' + aspect + ']'].concat(args));
      },
      // { aspect: enabled } for every aspect that's been enabled or probed.
      aspects: function () {
        var out = {};
        Object.keys(known).forEach(function (k) { out[k] = enabled[k] === true; });
        return out;
      }
    };
  }

  // --- viewport: the single owner of window-level resize/orientation --------
  // breakpoint: the LAYOUT bucket by window width alone — 'mobile' (<= mobile
  // line) | 'tablet' (<= tablet line) | 'desktop' — the same lines as the CSS
  // @media rules ($mobile-breakpoint / $tablet-breakpoint) and the same name and
  // meaning as web-components-core's env.breakpoint. A narrowed desktop counts
  // as mobile; for "what kind of device" use pureCss.device.class instead.
  // 'viewport:breakpoint' fires only when the bucket flips, never per resize.
  if (!pa.viewport) {
    var vp = pa.viewport = { width: 0, height: 0, orientation: 'landscape', breakpoint: 'desktop' };
    var raf = null;
    function resolveBreakpoint(width) {
      var cfg = pa.config || {};
      if (width <= (cfg.mobileBreakpoint || 768)) return 'mobile';
      if (width <= (cfg.tabletBreakpoint || 1024)) return 'tablet';
      return 'desktop';
    }
    function measure() {
      vp.width = window.innerWidth;
      vp.height = window.innerHeight;
      // CSS-parity: "portrait" == taller-than-wide, device-agnostic.
      vp.orientation = vp.height >= vp.width ? 'portrait' : 'landscape';
    }
    // Re-measure, emit the size event, then 'viewport:breakpoint' if the bucket flipped.
    var update = function (event) {
      var before = vp.breakpoint;
      measure();
      vp.breakpoint = resolveBreakpoint(vp.width);
      pa.events.emit(event, vp);
      if (vp.breakpoint !== before) pa.events.emit('viewport:breakpoint', vp);
    };
    vp.refreshBreakpoint = function () { vp.breakpoint = resolveBreakpoint(vp.width); };
    measure();
    window.addEventListener('resize', function () {
      if (raf) return; // coalesce a burst of resizes into one frame
      raf = requestAnimationFrame(function () {
        raf = null;
        update('viewport:resize');
      });
    }, { passive: true });

    // Orientation via matchMedia — well-supported and fires on desktop pivot too.
    var mq = window.matchMedia('(orientation: portrait)');
    var onOrient = function () { update('viewport:orientation'); };
    if (mq.addEventListener) mq.addEventListener('change', onOrient);
    else if (mq.addListener) mq.addListener(onOrient); // Safari <14
  }

  // --- colorScheme: the single owner of the OS light/dark preference --------
  if (!pa.colorScheme) {
    var cs = pa.colorScheme = { mode: 'light' };
    var csmq = window.matchMedia('(prefers-color-scheme: dark)');
    var readScheme = function () { cs.mode = csmq.matches ? 'dark' : 'light'; };
    readScheme();
    var onScheme = function () { readScheme(); pa.events.emit('colorscheme:change', cs); };
    if (csmq.addEventListener) csmq.addEventListener('change', onScheme);
    else if (csmq.addListener) csmq.addListener(onScheme); // Safari <14
  }

  // --- config: the shared UI-behavior baseline (foundation half) ------------
  // The engines that moved here (fit, container-breakpoint) + the shell pieces
  // (device classification, sidebar-resize, search debounce) read these. The
  // admin facade layers transition/toast/severity on top of this same object.
  if (!pa.config) pa.config = {};
  (function initConfig(cfg) {
    // Read a numeric CSS variable off :root (px / ms / unitless → number).
    function readCssNumber(name, fallback) {
      try {
        var raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        var n = parseFloat(raw);
        return isNaN(n) ? fallback : n;
      } catch (e) { return fallback; }
    }

    // Fill only the keys a consumer hasn't already set (shallow).
    function fillDefaults(target, defs) {
      Object.keys(defs).forEach(function (k) {
        if (target[k] === undefined) target[k] = defs[k];
      });
    }

    // mobileBreakpoint / tabletBreakpoint (px) — the layout lines, SINGLE-SOURCED
    // from CSS so JS and the @media rules agree. Honour an explicit consumer
    // override; else --pc-breakpoint-* — the COMPILED line (SCSS
    // $mobile-breakpoint / $tablet-breakpoint), which is what pure-css's @media
    // rules use (@media can't read var(), so a runtime --base-* override would
    // move the JS line but not the CSS one); else the contract token
    // --base-breakpoint-* (pure-css.js without pure-css's CSS); else 768 / 1024.
    var readBreakpoint = function (name) {
      return readCssNumber('--pc-breakpoint-' + name, readCssNumber('--base-breakpoint-' + name, NaN));
    };
    var fromCss = { mobile: cfg.mobileBreakpoint == null, tablet: cfg.tabletBreakpoint == null };
    var mobileRead = fromCss.mobile ? readBreakpoint('mobile') : NaN;
    var tabletRead = fromCss.tablet ? readBreakpoint('tablet') : NaN;
    if (fromCss.mobile) cfg.mobileBreakpoint = isNaN(mobileRead) ? 768 : mobileRead;
    if (fromCss.tablet) cfg.tabletBreakpoint = isNaN(tabletRead) ? 1024 : tabletRead;
    // No token yet while the page is still loading (a stylesheet injected by JS or
    // still downloading): read once more on window `load`, so the defaults aren't
    // locked in for good (core environment.ts, review V-13). Bounded: nothing after load.
    if ((fromCss.mobile || fromCss.tablet) && isNaN(mobileRead) && isNaN(tabletRead) &&
        document.readyState !== 'complete') {
      window.addEventListener('load', function () {
        var mobile = readBreakpoint('mobile');
        var tablet = readBreakpoint('tablet');
        if (fromCss.mobile && !isNaN(mobile)) cfg.mobileBreakpoint = mobile;
        if (fromCss.tablet && !isNaN(tablet)) cfg.tabletBreakpoint = tablet;
        if ((isNaN(mobile) && isNaN(tablet)) || !pa.viewport || !pa.viewport.refreshBreakpoint) return;
        var before = pa.viewport.breakpoint;
        pa.viewport.refreshBreakpoint();
        if (pa.viewport.breakpoint !== before) pa.events.emit('viewport:breakpoint', pa.viewport);
      }, { once: true });
    }

    // typingDebounceDelay (ms) — debounce for search / autocomplete / filter inputs.
    if (cfg.typingDebounceDelay == null) {
      cfg.typingDebounceDelay = 300;
    }

    // tabletMinShortSide (px) — the phone/tablet boundary applied to the SHORTER
    // viewport side (Material sw600dp), consumed by pureCss.device.
    if (cfg.tabletMinShortSide == null) {
      cfg.tabletMinShortSide = 600;
    }

    // fit.* — the Fit engine (fit.js). defaultPriority is the priority a slot
    // falls back to when it declares data-pc-fit but no data-pc-fit-priority.
    cfg.fit = cfg.fit || {};
    fillDefaults(cfg.fit, {
      defaultPriority: 0
    });

    // containerBreakpoint.* — the Container Breakpoint engine. hysteresis is the
    // dead-band applied at every threshold; hiddenClass is the utility class the
    // engine toggles on [data-pc-show] descendants to hide them outside their mode(s).
    cfg.containerBreakpoint = cfg.containerBreakpoint || {};
    fillDefaults(cfg.containerBreakpoint, {
      hysteresis: 1,
      hiddenClass: 'd-none'
    });
  })(pa.config);
  // The viewport was measured before the config existed — resolve its bucket now.
  if (pa.viewport.refreshBreakpoint) pa.viewport.refreshBreakpoint();

  // --- device: capability-first device classification -----------------------
  // Capability decides FIRST: a non-touch-primary pointer (a real mouse) is
  // ALWAYS 'desktop' at any width. Only touch-primary devices consult the size
  // line: short side below config.tabletMinShortSide => 'mobile', else 'tablet'.
  // The short side is min(viewport width, the SCREEN's short side) — a soft
  // keyboard shrinking the viewport height can't turn a landscape tablet into a
  // phone mid-typing, while a narrow window (Slide Over) still reads 'mobile'.
  // Without a screen size: the shorter viewport side. Same rule as core's
  // classifyDevice (review V-05). Feature detection (matchMedia), not UA sniffing.
  if (!pa.device) {
    var dev = pa.device = { class: 'desktop', isTouchPrimary: false };
    var coarseMq = window.matchMedia('(pointer: coarse)');
    var hoverMq = window.matchMedia('(hover: hover)');
    var classifyDevice = function () {
      var touchPrimary = coarseMq.matches && !hoverMq.matches;
      dev.isTouchPrimary = touchPrimary;
      if (!touchPrimary) return 'desktop';
      var screenShort = window.screen ? Math.min(window.screen.width, window.screen.height) : NaN;
      var shortSide = isFinite(screenShort) && screenShort > 0
        ? Math.min(window.innerWidth, screenShort)
        : Math.min(window.innerWidth, window.innerHeight);
      var line = (pa.config && pa.config.tabletMinShortSide) || 600;
      return shortSide < line ? 'mobile' : 'tablet';
    };
    var reclassify = function () {
      var next = classifyDevice();
      if (next === dev.class) return;
      dev.class = next;
      pa.events.emit('device:change', dev);
    };
    dev.class = classifyDevice();
    pa.events.on('viewport:resize', reclassify);
    pa.events.on('viewport:orientation', reclassify);
    if (coarseMq.addEventListener) {
      coarseMq.addEventListener('change', reclassify);
      hoverMq.addEventListener('change', reclassify);
    } else if (coarseMq.addListener) { // Safari <14
      coarseMq.addListener(reclassify);
      hoverMq.addListener(reclassify);
    }
  }

  // --- overlay: scroll lock, keyboard inset and the layer stack -------------
  //
  // Every overlay (modal, dialog, drawer, side panel, popover, menu) opens as a
  // LAYER. The stack gives all of them the same behaviour:
  //   - Esc closes the TOPMOST layer only (one listener, not one per component),
  //     and a layer that can't be dismissed stops it there. A menu / popover
  //     that handles Esc itself calls preventDefault() and the stack skips it;
  //   - a press outside closes layers from the top down until it reaches one
  //     that contains the press (a popover inside a panel closes, the panel stays).
  //     Presses inside [data-pc-overlay-ignore] (menus moved to <body>) count as inside;
  //   - lockScroll layers share one ref-counted body lock;
  //   - trapFocus layers keep Tab inside; on close focus goes back to the
  //     trigger (or whatever was focused when the layer opened);
  //   - the trigger gets aria-expanded="true|false";
  //   - closing a layer closes the layers opened from inside it (a panel takes
  //     its open menu with it);
  //   - opts.group: opening a layer closes the other open layers of its group,
  //     except the ones it was opened from (a submenu keeps its parent menu).
  //     Menus use group 'menu', which is how only one menu is open at a time,
  //     and any layer opening closes the open menus it wasn't opened from;
  //   - opts.raise: an element moved to <body> (a menu panel) is lifted above
  //     the layer it was opened from, so a menu inside a modal isn't covered.
  // A component adds its own open class, calls overlay.open(el, opts), and does
  // its closing DOM work in opts.onClose — which runs however the layer closes
  // (Esc, outside press, handle.close(), overlay.close(el)).
  if (!pa.overlay) {
    // Ref-counted body-scroll lock, SHARED with @keenmate/web-components-core
    // (src/overlay/scroll-lock.ts): one count and one saved snapshot on
    // globalThis[Symbol.for('km-scroll-lock')] = { count, saved: { scrollX,
    // scrollY, style, body?, rootStyle? } | null }, so a pure-css modal and a web
    // component's fullscreen sheet hold ONE lock. The first lock (0→1, whoever
    // takes it) records the scroll position, the body's and <html>'s inline styles
    // and the body itself, then pins it (position:fixed at minus the scroll offset
    // + overflow:hidden; iOS Safari ignores overflow:hidden alone; padded by the
    // scrollbar width so the content doesn't jump sideways) and sets <html>
    // overflow-x:hidden (a page wider than the phone screen would keep the browser
    // zoomed out under a sheet); the last release (1→0) restores the styles on the
    // PINNED body (saved.body, else the current one) and <html>, and jumps back
    // instantly. Both sides pin the SAME properties, so either side can undo the
    // other's pin. Returns an idempotent release fn.
    var PINNED_PROPERTIES = ['position', 'top', 'left', 'right', 'width', 'overflow', 'padding-right'];
    var ROOT_PROPERTIES = ['overflow-x'];
    var lockState = function () {
      var key = typeof Symbol === 'function' && Symbol.for ? Symbol.for('km-scroll-lock') : '__kmScrollLock';
      var g = typeof globalThis !== 'undefined' ? globalThis : window;
      return g[key] || (g[key] = { count: 0, saved: null });
    };
    var applyLock = function () {
      var body = document.body;
      var scrollX = window.scrollX || 0;
      var scrollY = window.scrollY || 0;
      var style = {};
      PINNED_PROPERTIES.forEach(function (prop) { style[prop] = body.style.getPropertyValue(prop); });
      var root = document.documentElement;
      var rootStyle = {};
      ROOT_PROPERTIES.forEach(function (prop) { rootStyle[prop] = root.style.getPropertyValue(prop); });
      lockState().saved = { scrollX: scrollX, scrollY: scrollY, style: style, body: body, rootStyle: rootStyle };
      // The root's content width before vs after pinning = exactly the vertical
      // scrollbar that disappeared (0 with overlay scrollbars / touch / scrollbar-gutter).
      // NOT innerWidth - clientWidth: on a zoomed-out phone page that's the horizontal overflow.
      var widthBefore = root.clientWidth;
      body.style.setProperty('position', 'fixed');
      body.style.setProperty('top', (-scrollY) + 'px');
      body.style.setProperty('left', (-scrollX) + 'px');
      body.style.setProperty('right', '0');
      body.style.setProperty('width', '100%');
      body.style.setProperty('overflow', 'hidden');
      root.style.setProperty('overflow-x', 'hidden');
      var scrollbar = widthBefore > 0 ? root.clientWidth - widthBefore : 0;
      if (scrollbar > 0) {
        // Pad the body by it so the content doesn't jump sideways while the lock holds.
        var padding = parseFloat(getComputedStyle(body).paddingRight) || 0;
        body.style.setProperty('padding-right', (padding + scrollbar) + 'px');
      }
    };
    var releaseLock = function () {
      var s = lockState();
      var saved = s.saved;
      s.saved = null;
      if (!saved) return;
      // The element that was pinned: a page that swapped <body> meanwhile keeps the
      // new body's own styles and the old one isn't left position:fixed.
      var body = saved.body || document.body;
      PINNED_PROPERTIES.forEach(function (prop) {
        var value = saved.style[prop];
        if (value) body.style.setProperty(prop, value);
        else body.style.removeProperty(prop);
      });
      // Optional: a joiner that didn't fill rootStyle (an older copy) leaves <html> alone.
      if (saved.rootStyle) {
        var root = body.ownerDocument.documentElement;
        ROOT_PROPERTIES.forEach(function (prop) {
          var value = saved.rootStyle[prop];
          if (value) root.style.setProperty(prop, value);
          else root.style.removeProperty(prop);
        });
      }
      // 'instant' beats a page-level scroll-behavior: smooth: the jump back must not animate.
      try { window.scrollTo({ left: saved.scrollX, top: saved.scrollY, behavior: 'instant' }); } catch (e) { /* ignore */ }
    };

    var FOCUSABLE = 'a[href],area[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),' +
      'select:not([disabled]),textarea:not([disabled]),iframe,summary,[contenteditable="true"],[tabindex]:not([tabindex="-1"])';
    var focusablesIn = function (el) {
      return Array.prototype.filter.call(el.querySelectorAll(FOCUSABLE), function (n) {
        return n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
      });
    };
    var resolveEl = function (x, scope) {
      if (!x) return null;
      if (typeof x === 'string') return (scope && scope.querySelector(x)) || document.querySelector(x);
      return x;
    };

    var layers = [];
    var findLayer = function (el) {
      for (var i = layers.length - 1; i >= 0; i--) if (layers[i].el === el) return layers[i];
      return null;
    };
    // Does the event path enter this layer (its element, its trigger, or any
    // `inside` element — e.g. a menu the component moved to <body>)?
    var pathEnters = function (layer, path) {
      for (var i = 0; i < path.length; i++) {
        var n = path[i];
        if (n === layer.el || n === layer.trigger) return true;
        for (var j = 0; j < layer.inside.length; j++) if (n === layer.inside[j]) return true;
      }
      return false;
    };

    // Is `node` inside this layer (its element or an `inside` element)?
    var within = function (layer, node) {
      if (!node) return false;
      if (layer.el.contains(node)) return true;
      for (var j = 0; j < layer.inside.length; j++) if (layer.inside[j].contains(node)) return true;
      return false;
    };
    // Was `child` opened from inside `layer` (its trigger or element sits in it)?
    var openedFrom = function (child, layer) {
      return child !== layer && (within(layer, child.trigger) || within(layer, child.el));
    };

    var closeLayer = function (layer, reason) {
      if (!layer || layer.closed) return false;
      if (layer.canClose && layer.canClose(reason) === false) return false;
      // The layers opened from inside this one close first (top down).
      for (var c = layers.length - 1; c >= 0; c--) {
        if (layers[c] && openedFrom(layers[c], layer)) closeLayer(layers[c], 'parent');
      }
      layer.closed = true;
      var idx = layers.indexOf(layer);
      if (idx !== -1) layers.splice(idx, 1);
      if (layer.release) layer.release();
      if (layer.raised) layer.el.style.zIndex = layer.raised.prev;
      if (layer.trigger) layer.trigger.setAttribute('aria-expanded', 'false');
      try { if (layer.onClose) layer.onClose(reason); } catch (e) { pa.debug.log('overlay', 'onClose threw', e); }
      if (layer.returnFocus) {
        var active = document.activeElement;
        var target = layer.trigger || layer.previousFocus;
        if (target && target.isConnected && (!active || active === document.body || layer.el.contains(active))) {
          try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
        }
      }
      pa.events.emit('overlay:close', { el: layer.el, reason: reason });
      return true;
    };

    var onKeydown = function (e) {
      var top = layers[layers.length - 1];
      if (!top) return;
      if (e.key === 'Escape' || e.key === 'Esc') {
        if (e.defaultPrevented || !top.closeOnEsc) return;
        e.preventDefault();
        closeLayer(top, 'escape');
        return;
      }
      // Tab: skip if a component used it (e.g. the command palette's completion).
      if (e.key === 'Tab' && top.trapFocus && !e.defaultPrevented) {
        var list = focusablesIn(top.el);
        if (!list.length) { e.preventDefault(); top.el.focus(); return; }
        var first = list[0];
        var last = list[list.length - 1];
        var active = document.activeElement;
        if (e.shiftKey && (active === first || !top.el.contains(active))) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (active === last || !top.el.contains(active))) { e.preventDefault(); first.focus(); }
      }
    };
    var onPointerdown = function (e) {
      if (!layers.length) return;
      var path = e.composedPath ? e.composedPath() : [e.target];
      for (var k = 0; k < path.length; k++) {
        if (path[k] && path[k].hasAttribute && path[k].hasAttribute('data-pc-overlay-ignore')) return;
      }
      // Top down: close every layer the press is outside of, stop at the first
      // one it lands in (or one that doesn't close on outside presses).
      for (var i = layers.length - 1; i >= 0; i--) {
        var layer = layers[i];
        if (pathEnters(layer, path) || !layer.closeOnOutside) break;
        closeLayer(layer, 'outside');
      }
    };
    // km-overlay-activate: the "one open at a time" channel of the Keenmate web
    // components (@keenmate/web-components-core src/overlay/active-overlay.ts):
    // a document CustomEvent { source, group }; every participant except
    // `source` in the same group dismisses. pure-css joins it without importing
    // anything: every layer that opens announces itself in the default
    // (ungrouped) group, the one the multiselect / date picker / command palette
    // dropdowns use, and an activation from anyone else closes our open menus.
    // Their ALL_GROUPS wildcard is Symbol.for('km-overlay-all-groups') since core
    // rc18; components built on older core create a per-bundle Symbol() with the
    // same description, so that's matched too.
    var KM_ACTIVATE = 'km-overlay-activate';
    var KM_ALL_GROUPS = typeof Symbol === 'function' && Symbol.for ? Symbol.for('km-overlay-all-groups') : null;
    var kmSource = {};
    var kmAnnounce = function () {
      try {
        document.dispatchEvent(new CustomEvent(KM_ACTIVATE, { detail: { source: kmSource, group: undefined } }));
      } catch (e) { /* no CustomEvent constructor */ }
    };
    var onKmActivate = function (e) {
      var d = e.detail || {};
      if (d.source === kmSource) return;
      // detail.ancestors (core rc19): the opener's chain, which must stay open.
      if (Array.isArray(d.ancestors) && d.ancestors.indexOf(kmSource) >= 0) return;
      var all = (KM_ALL_GROUPS && d.group === KM_ALL_GROUPS) ||
        (typeof d.group === 'symbol' && d.group.description === 'km-overlay-all-groups');
      if (d.group !== undefined && !all) return;
      pa.overlay.closeGroup('menu', 'overlay');
      if (pa.menus) pa.menus.closeRegistered(null);
    };
    document.addEventListener(KM_ACTIVATE, onKmActivate);

    var listening = false;
    var listen = function () {
      if (listening) return;
      listening = true;
      // window, bubble phase: runs AFTER component handlers on document/elements,
      // so a menu or popover that closes itself on Esc calls preventDefault() and
      // the layer below it stays open.
      window.addEventListener('keydown', onKeydown);
      document.addEventListener('pointerdown', onPointerdown, true);
    };

    pa.overlay = {
      // Is page scroll locked right now (by pure-css OR a web component)?
      isScrollLocked: function () { return lockState().count > 0; },

      lockBodyScroll: function () {
        if (!document.body) return function () {};
        var s = lockState();
        if (s.count === 0) applyLock();
        s.count++;
        var released = false;
        return function () {
          if (released) return;
          released = true;
          var current = lockState();
          current.count = Math.max(0, current.count - 1);
          if (current.count === 0 && document.body) releaseLock();
        };
      },

      // Open `el` as the new top layer. Returns a handle { el, close(reason), isTop() }.
      // Opening an element that is already open returns its existing handle.
      // opts:
      //   modal          shorthand: lockScroll + trapFocus (default false)
      //   lockScroll     lock the page behind (default: modal)
      //   trapFocus      keep Tab inside el (default: modal)
      //   closeOnEsc     default true
      //   closeOnOutside default true — a press outside el / trigger / inside[]
      //   trigger        the opening control: gets aria-expanded, gets focus back
      //   inside         extra elements that count as inside (menus moved to <body>)
      //   initialFocus   element | selector | false. Default: trapFocus layers
      //                  focus [autofocus] or the first focusable; others don't move focus
      //   returnFocus    default true
      //   canClose(reason)  return false to refuse (e.g. a confirm-before-close)
      //   onClose(reason)   do the closing DOM work; reason: 'escape' | 'outside' | 'group' |
      //                     'parent' | 'menu' | anything passed to close()
      //   group          name; opening closes the other open layers of the group
      //                  except its own ancestors ('menu' = one open menu at a time)
      //   raise          lift el's z-index above the layer it was opened from
      //                  (for panels moved to <body>, e.g. menus)
      open: function (el, opts) {
        el = resolveEl(el);
        if (!el) return null;
        var existing = findLayer(el);
        if (existing) return existing.handle;
        opts = opts || {};
        listen();
        var modal = !!opts.modal;
        var layer = {
          el: el,
          trigger: resolveEl(opts.trigger),
          inside: (opts.inside || []).map(function (x) { return resolveEl(x); }).filter(Boolean),
          closeOnEsc: opts.closeOnEsc !== false,
          closeOnOutside: opts.closeOnOutside !== false,
          trapFocus: opts.trapFocus != null ? !!opts.trapFocus : modal,
          returnFocus: opts.returnFocus !== false,
          canClose: opts.canClose,
          onClose: opts.onClose,
          group: opts.group || null,
          raised: null,
          previousFocus: document.activeElement,
          release: null,
          closed: false
        };
        layer.handle = {
          el: el,
          close: function (reason) { return closeLayer(layer, reason || 'api'); },
          isTop: function () { return layers[layers.length - 1] === layer; }
        };
        // One open per group: close the others, except the ones this layer is
        // opened from. Menus are transient, so ANY layer opening (a panel, a
        // modal) closes the open menus it wasn't opened from.
        for (var g = layers.length - 1; g >= 0; g--) {
          var other = layers[g];
          if (!other || openedFrom(layer, other)) continue;
          if ((layer.group && other.group === layer.group) || other.group === 'menu') closeLayer(other, 'group');
        }
        if (layer.group) {
          // Menus that aren't layers coordinate through the pureCss.menus registry.
          if (layer.group === 'menu' && pa.menus) pa.menus.closeRegistered(null);
        }
        if (opts.raise) {
          // Above the topmost layer it was opened from, else above the top of the stack.
          var below = null;
          for (var b = layers.length - 1; b >= 0; b--) {
            if (openedFrom(layer, layers[b])) { below = layers[b]; break; }
          }
          below = below || layers[layers.length - 1];
          var zBelow = below ? parseInt(getComputedStyle(below.el).zIndex, 10) : NaN;
          var zOwn = parseInt(getComputedStyle(el).zIndex, 10);
          if (!isNaN(zBelow) && (isNaN(zOwn) || zOwn <= zBelow)) {
            layer.raised = { prev: el.style.zIndex };
            el.style.zIndex = String(zBelow + 1);
          }
        }
        layers.push(layer);
        if (opts.lockScroll != null ? opts.lockScroll : modal) layer.release = pa.overlay.lockBodyScroll();
        if (layer.trigger) layer.trigger.setAttribute('aria-expanded', 'true');
        var initial = opts.initialFocus;
        if (initial !== false && (initial || layer.trapFocus)) {
          // After the open class has applied (visibility:hidden elements can't take focus).
          requestAnimationFrame(function () {
            if (layer.closed) return;
            var target = initial ? resolveEl(initial, el) : (el.querySelector('[autofocus]') || focusablesIn(el)[0]);
            if (!target) { if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); target = el; }
            try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
          });
        }
        kmAnnounce();
        pa.events.emit('overlay:open', { el: el });
        return layer.handle;
      },

      // Close the layer for `el` (runs its onClose). Returns false if it wasn't
      // open or canClose refused.
      close: function (el, reason) {
        return closeLayer(findLayer(resolveEl(el)), reason || 'api');
      },
      isOpen: function (el) { return !!findLayer(resolveEl(el)); },
      get: function (el) { var l = findLayer(resolveEl(el)); return l ? l.handle : null; },
      top: function () { var l = layers[layers.length - 1]; return l ? l.el : null; },
      // Tell the web components an overlay opened (km-overlay-activate, default
      // group), so their open dropdowns close. open() does this for every layer.
      announce: kmAnnounce,
      // Close every open layer of a group (e.g. 'menu'). Returns how many closed.
      closeGroup: function (group, reason) {
        var n = 0;
        for (var i = layers.length - 1; i >= 0; i--) {
          if (layers[i] && layers[i].group === group && closeLayer(layers[i], reason || 'group')) n++;
        }
        return n;
      },
      count: function () { return layers.length; },

      // Pin a fixed fullscreen panel's bottom edge above the soft keyboard by
      // tracking window.visualViewport. Returns a cleanup. No-op where
      // visualViewport is unavailable.
      // core's fitToVisibleViewport (src/overlay/keyboard-inset.ts). Uses the panel's
      // own window (an iframe panel tracks its iframe), skips frames while the user has
      // pinch-zoomed (vv.scale !== 1: the visual viewport is small for another reason),
      // and the cleanup puts back the inline height / top the panel had before.
      observeKeyboardInset: function (panel) {
        if (!panel) return function () {};
        var view = (panel.ownerDocument && panel.ownerDocument.defaultView) || window;
        var vv = view.visualViewport;
        if (!vv) return function () {};
        var previous = { height: panel.style.height, top: panel.style.top };
        var raf = null;
        var apply = function () {
          raf = null;
          if (vv.scale !== 1) return; // pinch-zoomed: keep the last size
          panel.style.height = vv.height + 'px';
          panel.style.top = vv.offsetTop + 'px';
        };
        var schedule = function () {
          if (raf) return;
          raf = view.requestAnimationFrame(apply);
        };
        vv.addEventListener('resize', schedule);
        vv.addEventListener('scroll', schedule);
        schedule();
        return function () {
          vv.removeEventListener('resize', schedule);
          vv.removeEventListener('scroll', schedule);
          if (raf) { view.cancelAnimationFrame(raf); raf = null; } // else a queued frame re-applies the height
          panel.style.height = previous.height;
          panel.style.top = previous.top;
        };
      }
    };
  }

  // --- menus: open-menu coordination ----------------------------------------
  // pure-css's menus (fit "•••", the navbar More menu, navbar dropdowns) are
  // overlay layers in group 'menu', so the stack keeps one open. The registry
  // bridges menus that aren't layers: such a menu registers its close function
  // and calls closeOthers(itsClose) when it opens, which closes the registered
  // menus AND the open 'menu' layers. A 'menu' layer opening closes the
  // registered menus in turn (closeRegistered).
  //
  // open(panel, trigger, opts) is how a menu opens as a layer, the one helper
  // for pure-css's menus and the frameworks' (split button, overflow menu, …):
  // overlay.open(panel, { group: 'menu', raise: true, trigger }) placed against
  // `trigger` with position.anchor() (position.js + Floating UI), or without
  // them a fixed spot under the trigger that follows scroll / resize.
  //   placement    'bottom-start' (default) | any anchor placement
  //   offset       gap to the trigger, px (default: --base-dropdown-offset at the
  //                trigger, else 4 — the same gap as the web components' panels)
  //   reference    element to place against (default: the trigger)
  //   matchWidth   'min' | 'exact' | 'max' against the reference width
  //   anchor       more anchor() options (merged last)
  //   portal       true: while open, the panel lives in the open modal <dialog> /
  //                popover around the trigger, else <body> (out of overflow
  //                clipping); on close it goes back where it was
  //   place(panel, reference)  replaces the fallback placement (no Floating UI)
  //   onClose(reason)  your closing DOM work, however it closes
  // The menu closes itself ('detached') when the trigger stops rendering.
  // Returns the overlay handle ({ close(reason), … }).
  var openMenu = function (panel, trigger, opts) {
    opts = opts || {};
    var placement = opts.placement || 'bottom-start';
    var pos = pa.position;
    var offset = opts.offset != null ? opts.offset
      : pos && pos.readDropdownOffset ? pos.readDropdownOffset(trigger) : 4;
    var reference = opts.reference || trigger;
    var home = null;
    if (opts.portal) {
      home = { parent: panel.parentNode, next: panel.nextSibling };
      var host = pos && pos.findOverlayContainer ? pos.findOverlayContainer(trigger) : document.body;
      if (panel.parentNode !== host) host.appendChild(panel);
    }
    var detached = function () { return !trigger.isConnected || trigger.getClientRects().length === 0; };
    var place = opts.place || function () {
      var r = reference.getBoundingClientRect();
      panel.style.position = 'fixed';
      panel.style.top = (r.bottom + offset) + 'px';
      if (/-end$/.test(placement)) {
        panel.style.left = 'auto';
        panel.style.right = Math.max(0, window.innerWidth - r.right) + 'px';
      } else {
        panel.style.left = r.left + 'px';
        panel.style.right = 'auto';
      }
    };
    var handle;
    var placed = null;
    var follow = function () {
      if (detached()) { handle.close('detached'); return; }
      place(panel, reference);
    };
    handle = pa.overlay.open(panel, {
      group: 'menu', raise: true, trigger: trigger,
      onClose: function (reason) {
        if (placed) placed.destroy();
        window.removeEventListener('scroll', follow, true);
        window.removeEventListener('resize', follow);
        if (home && home.parent) home.parent.insertBefore(panel, home.next && home.next.parentNode === home.parent ? home.next : null);
        if (opts.onClose) opts.onClose(reason);
      }
    });
    if (pos && pos.isAvailable()) {
      panel.style.right = '';
      var anchorOpts = {
        placement: placement, offset: offset, inheritThemeFrom: trigger,
        beforeComputeCallback: function () { if (detached()) handle.close('detached'); }
      };
      if (opts.matchWidth) anchorOpts.matchWidth = opts.matchWidth;
      if (opts.anchor) Object.keys(opts.anchor).forEach(function (k) { anchorOpts[k] = opts.anchor[k]; });
      placed = pos.anchor(panel, reference, anchorOpts);
    } else {
      follow();
      window.addEventListener('scroll', follow, true);
      window.addEventListener('resize', follow);
    }
    return handle;
  };

  if (!pa.menus) {
    pa.menus = {
      open: openMenu,
      closers: [],
      register: function (fn) { this.closers.push(fn); return fn; },
      closeRegistered: function (self) {
        this.closers.forEach(function (fn) {
          if (fn !== self) { try { fn(); } catch (e) { /* ignore */ } }
        });
      },
      closeOthers: function (self) {
        this.closeRegistered(self);
        if (pa.overlay && pa.overlay.closeGroup) pa.overlay.closeGroup('menu', 'menu');
        if (pa.overlay && pa.overlay.announce) pa.overlay.announce();
        pa.events.emit('menu:opened', { id: self && self.paMenuId });
      }
    };
  }

  // --- components.initAll: init every registered component under a scope -----
  if (!pa.components.initAll) {
    pa.components.initAll = function (scope) {
      Object.keys(pa.components).forEach(function (name) {
        if (name === 'initAll') return;
        var c = pa.components[name];
        if (!c) return;
        try {
          if (typeof c.initAll === 'function') c.initAll(scope);
          else if (typeof c.init === 'function') c.init(scope);
        } catch (e) { pa.debug.log('components', name + '.initAll threw', e); }
      });
    };
  }
})();
