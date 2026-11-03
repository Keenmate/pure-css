/**
 * Pure CSS — Positioning: pureCss.position.anchor()
 *
 * A PORT of @keenmate/web-components-core's positioning primitive, kept the same
 * on purpose so the shell and the web components place floating panels the same
 * way, and a fix found in one is carried to the other:
 *
 *   anchor()                       ← src/positioning/anchor.ts
 *   getFixedPositionOffsetParent,  ← src/positioning/containing-block.ts
 *   findContainingBlockCulprit,
 *   describeContainingBlockProps,
 *   detectFixedDrift
 *   composedParent / -Closest      ← src/dom/composed-tree.ts
 *
 * Ported from web-components-core 1.0.0-rc15 @ 1882e6f (2026-11-02). Same option
 * names, same defaults, same middleware order. When you change behaviour here,
 * change it there too (and the other way round), and bump the line above.
 *
 * Needs Floating UI (window.FloatingUIDOM): load vendor/floating-ui.min.js first
 * (1.8.0, the version core pins). Without it anchor() places nothing and returns
 * a no-op handle; check pureCss.position.isAvailable() to keep a fallback.
 *
 *   var h = pureCss.position.anchor(panel, trigger, { placement: 'bottom-end' });
 *   h.update();   // recompute once
 *   h.destroy();  // stop following (call on close)
 *
 * Options (AnchorOptions, see anchor.ts / types.ts for the long form):
 *   placement        'bottom-start' (default) | any Floating UI placement
 *   strategy         'fixed' (default) | 'absolute'
 *   offset           4 (default) | { mainAxis, crossAxis, alignmentAxis }
 *   shouldFlip       true (default)
 *   shift            8 (default) | false — viewport padding to stay in view
 *   matchWidth       false (default) | 'min' | 'exact' | 'max' — against the reference width
 *   lockPlacement    false (default) | true (flip back to the initial placement) |
 *                    'freeze' (flip once on open, then pin)
 *   shouldAutoUpdate true (default) — follow scroll / resize (Floating UI autoUpdate)
 *   autoUpdateOptions  forwarded to autoUpdate
 *   beforeComputeCallback()  runs before every computation
 *   inheritThemeFrom element — copy its nearest [data-theme] onto the floating element
 *   platform         custom Floating UI platform (escape hatch)
 *   shouldUseFixedContainingBlock  resolve the fixed containing block from the
 *                    FLOATING element, ignoring contain / container-type
 *   flipPadding      extra edge padding before flipping
 *   maxHeight / maxWidth  true | { padding } — cap to the available space
 *   arrow            { element, padding }
 *   placedCallback(placement), computedCallback({ x, y, placement }),
 *   driftCallback(report)  — only when the panel landed off target
 */
(function () {
  'use strict';

  var pa = (window.pureCss = window.pureCss || {});
  if (pa.position) return;

  function fui() { return window.FloatingUIDOM || null; }

  // --- composed-tree.ts --------------------------------------------------------

  // The parent element, crossing a shadow root to its host.
  function composedParent(node) {
    if (node.parentElement) return node.parentElement;
    var root = node.getRootNode && node.getRootNode();
    return typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot ? root.host : null;
  }

  // Like Element.closest, but keeps going past shadow roots into the host's tree.
  function composedClosest(el, selector) {
    for (var node = el; node; node = composedParent(node)) {
      if (node.matches(selector)) return node;
    }
    return null;
  }

  // --- containing-block.ts -----------------------------------------------------

  function notNone(v) { return !!v && v !== 'none'; }

  var isWebKitValue;
  // WebKit doesn't make filter / backdrop-filter a fixed containing block (same probe as Floating UI).
  function isWebKit() {
    if (isWebKitValue === undefined) {
      isWebKitValue = typeof CSS !== 'undefined' && !!CSS.supports && CSS.supports('-webkit-backdrop-filter', 'none');
    }
    return isWebKitValue;
  }

  // The properties in `cs` that reliably establish a fixed-positioning containing
  // block, as "name: value" strings. Mirrors Floating UI's isContainingBlock
  // (incl. translate / scale / rotate and the WebKit filter exception) minus
  // contain / container-type, which browsers don't reliably honour for fixed.
  function fixedContainingBlockProps(cs) {
    var props = [];
    ['transform', 'translate', 'scale', 'rotate', 'perspective'].forEach(function (name) {
      if (notNone(cs[name])) props.push(name + ': ' + cs[name]);
    });
    if (!isWebKit()) {
      if (notNone(cs.filter)) props.push('filter: ' + cs.filter);
      if (notNone(cs.backdropFilter)) props.push('backdrop-filter: ' + cs.backdropFilter);
    }
    if (cs.willChange && /transform|translate|scale|rotate|perspective|filter/.test(cs.willChange)) {
      props.push('will-change: ' + cs.willChange);
    }
    return props;
  }

  // The element position:fixed descendants of `el` are anchored to, or window.
  // Starts at the PARENT: an element is never its own containing block.
  function getFixedPositionOffsetParent(el) {
    var node = composedParent(el);
    while (node) {
      if (node === document.body || node === document.documentElement) break;
      if (fixedContainingBlockProps(getComputedStyle(node)).length > 0) return node;
      node = composedParent(node);
    }
    return window;
  }

  // The first ancestor whose viewport rect matches the observed drift, or null.
  function findContainingBlockCulprit(el, driftX, driftY) {
    for (var node = el; node; node = composedParent(node)) {
      if (node === document.body || node === document.documentElement) break;
      var rect = node.getBoundingClientRect();
      if (Math.abs(rect.x - driftX) < 2 && Math.abs(rect.y - driftY) < 2) return node;
    }
    return null;
  }

  // The containing-block-establishing CSS set on `el`, for a "likely culprit: has …" hint.
  function describeContainingBlockProps(el) {
    var cs = getComputedStyle(el);
    var props = fixedContainingBlockProps(cs);
    if (cs.contain && /\b(paint|layout|strict|content)\b/.test(cs.contain)) props.push('contain: ' + cs.contain);
    var ct = cs.containerType;
    if (ct && ct !== 'normal') props.push('container-type: ' + ct);
    return props.join('; ');
  }

  // A short <tag#id.class> description of `el` (up to two classes), for logs.
  function describeElement(el) {
    var id = el.id ? '#' + el.id : '';
    var cls = typeof el.className === 'string' && el.className
      ? '.' + el.className.split(/\s+/).filter(Boolean).slice(0, 2).join('.')
      : '';
    return '<' + el.tagName.toLowerCase() + id + cls + '>';
  }

  // Verify a fixed panel landed where it was positioned; explain it if not.
  // Returns null within `tolerance` (default 1.5px), else
  // { driftX, driftY, culprit, culpritDescription, culpritCss }.
  function detectFixedDrift(opts) {
    var tolerance = opts.tolerance != null ? opts.tolerance : 1.5;
    var originX = 0;
    var originY = 0;
    if (opts.offsetParent instanceof Element) {
      var cbRect = opts.offsetParent.getBoundingClientRect();
      var cbStyle = getComputedStyle(opts.offsetParent);
      originX = cbRect.x + (parseFloat(cbStyle.borderLeftWidth) || 0);
      originY = cbRect.y + (parseFloat(cbStyle.borderTopWidth) || 0);
    }
    var rect = opts.panel.getBoundingClientRect();
    var driftX = rect.x - (originX + opts.expectedX);
    var driftY = rect.y - (originY + opts.expectedY);
    if (Math.abs(driftX) < tolerance && Math.abs(driftY) < tolerance) return null;
    var culprit = findContainingBlockCulprit(opts.reference, driftX, driftY);
    return {
      driftX: driftX,
      driftY: driftY,
      culprit: culprit,
      culpritDescription: culprit ? describeElement(culprit) : 'an ancestor element (could not auto-identify)',
      culpritCss: culprit ? describeContainingBlockProps(culprit) : ''
    };
  }

  // --- anchor.ts -----------------------------------------------------------------

  // Copy the nearest data-theme from `source` onto `target` (self or ancestor, across shadow roots).
  function inheritTheme(source, target) {
    var themed = composedClosest(source, '[data-theme]');
    var theme = themed && themed.getAttribute('data-theme');
    if (theme != null) target.setAttribute('data-theme', theme);
  }

  var OPPOSITE_SIDE = { top: 'bottom', right: 'left', bottom: 'top', left: 'right' };

  // Position an arrow element on the side facing the reference (centered via its own size).
  function positionArrow(el, placement, data) {
    if (!data) return;
    var staticSide = OPPOSITE_SIDE[placement.split('-')[0]];
    el.style.left = data.x != null ? data.x + 'px' : '';
    el.style.top = data.y != null ? data.y + 'px' : '';
    el.style.right = '';
    el.style.bottom = '';
    el.style[staticSide] = '-' + (el.offsetWidth / 2) + 'px';
  }

  // The middleware stack in the canonical order: offset → size → flip → shift
  // (→ maxHeight / maxWidth size → arrow). `flipEnabled` drops flip after freezing.
  function buildMiddleware(F, opts, flipEnabled) {
    var middleware = [F.offset(opts.offset != null ? opts.offset : 4)];

    if (opts.matchWidth) {
      var mode = opts.matchWidth;
      middleware.push(F.size({
        apply: function (state) {
          var width = state.rects.reference.width + 'px';
          // 'exact' pins the width; 'min' floors it; 'max' caps it.
          if (mode === 'exact') state.elements.floating.style.width = width;
          else if (mode === 'max') state.elements.floating.style.maxWidth = width;
          else state.elements.floating.style.minWidth = width;
        }
      }));
    }

    if (flipEnabled) {
      var flipOpts = {};
      if (opts.lockPlacement === true) flipOpts.fallbackStrategy = 'initialPlacement';
      if (opts.flipPadding != null) flipOpts.padding = opts.flipPadding;
      middleware.push(F.flip(flipOpts));
    }

    var shift = opts.shift != null ? opts.shift : 8;
    if (shift !== false) middleware.push(F.shift({ padding: shift }));

    // Height cap: scroll internally instead of overflowing.
    if (opts.maxHeight) {
      middleware.push(F.size({
        padding: typeof opts.maxHeight === 'object' ? opts.maxHeight.padding : undefined,
        apply: function (state) {
          state.elements.floating.style.maxHeight = Math.max(0, state.availableHeight) + 'px';
        }
      }));
    }

    // Width cap: a resizable panel can't overflow the viewport horizontally.
    if (opts.maxWidth) {
      middleware.push(F.size({
        padding: typeof opts.maxWidth === 'object' ? opts.maxWidth.padding : undefined,
        apply: function (state) {
          state.elements.floating.style.maxWidth = Math.max(0, state.availableWidth) + 'px';
        }
      }));
    }

    // Arrow last (Floating UI requirement): it reads the final coordinates.
    if (opts.arrow) middleware.push(F.arrow({ element: opts.arrow.element, padding: opts.arrow.padding }));

    return middleware;
  }

  var warnedMissing = false;

  // Position `floating` against `reference` and keep it there. Returns
  // { update(), destroy() }. `floating` must already be in the document.
  function anchor(floating, reference, opts) {
    opts = opts || {};
    var F = fui();
    if (!F) {
      if (!warnedMissing && pa.debug && pa.debug.log) {
        warnedMissing = true;
        pa.debug.log('position', 'Floating UI not loaded (vendor/floating-ui.min.js); anchor() is a no-op');
      }
      return { update: function () {}, destroy: function () {} };
    }

    var strategy = opts.strategy || 'fixed';

    if (opts.inheritThemeFrom) inheritTheme(opts.inheritThemeFrom, floating);

    floating.style.position = strategy;
    floating.style.left = '0';
    floating.style.top = '0';

    // Mutable so lockPlacement: 'freeze' can pin the first resolved placement.
    var placement = opts.placement || 'bottom-start';
    var flipEnabled = opts.shouldFlip != null ? opts.shouldFlip : true;
    var middleware = buildMiddleware(F, opts, flipEnabled);
    var freeze = opts.lockPlacement === 'freeze';
    var frozen = false;

    // shouldUseFixedContainingBlock sugar; an explicit platform wins.
    var useFixedCB = !!opts.shouldUseFixedContainingBlock && !opts.platform;
    var effectivePlatform = opts.platform ||
      (useFixedCB
        ? Object.assign({}, F.platform, { getOffsetParent: function () { return getFixedPositionOffsetParent(floating); } })
        : undefined);

    // computePosition resolves async: a result landing after destroy() must not
    // move the panel or fire callbacks.
    var isDestroyed = false;
    var run = function () {
      if (isDestroyed) return;
      if (opts.beforeComputeCallback) opts.beforeComputeCallback();
      var config = { placement: placement, strategy: strategy, middleware: middleware };
      if (effectivePlatform) config.platform = effectivePlatform;
      F.computePosition(reference, floating, config).then(function (res) {
        if (isDestroyed) return;
        floating.style.left = res.x + 'px';
        floating.style.top = res.y + 'px';
        if (opts.arrow) positionArrow(opts.arrow.element, res.placement, res.middlewareData.arrow);
        if (freeze && !frozen) {
          frozen = true;
          placement = res.placement;
          flipEnabled = false;
          middleware = buildMiddleware(F, opts, false);
        }
        if (opts.placedCallback) opts.placedCallback(res.placement);
        if (opts.computedCallback) opts.computedCallback({ x: res.x, y: res.y, placement: res.placement });
        if (opts.driftCallback && reference instanceof Element) {
          var offsetParent = useFixedCB ? getFixedPositionOffsetParent(floating) : window;
          var report = detectFixedDrift({ panel: floating, reference: reference, expectedX: res.x, expectedY: res.y, offsetParent: offsetParent });
          if (report) opts.driftCallback(report);
        }
      });
    };

    var cleanup;
    if (opts.shouldAutoUpdate != null ? opts.shouldAutoUpdate : true) cleanup = F.autoUpdate(reference, floating, run, opts.autoUpdateOptions);
    else run();

    return {
      update: run,
      destroy: function () {
        isDestroyed = true;
        if (cleanup) cleanup();
        cleanup = undefined;
      }
    };
  }

  pa.position = {
    anchor: anchor,
    isAvailable: function () { return !!fui(); },
    getFixedPositionOffsetParent: getFixedPositionOffsetParent,
    findContainingBlockCulprit: findContainingBlockCulprit,
    describeContainingBlockProps: describeContainingBlockProps,
    detectFixedDrift: detectFixedDrift,
    composedParent: composedParent,
    composedClosest: composedClosest
  };
})();
