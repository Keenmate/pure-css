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
 *   findOverlayContainer           ← src/positioning/overlay-container.ts
 *   readDropdownOffset             ← src/positioning/dropdown-offset.ts
 *   inheritTheme                   ← src/positioning/inherit-theme.ts
 *   deepParent / deepClosest /     ← src/dom/composed-tree.ts
 *   isDeepInside
 *
 * Ported from web-components-core 1.0.0-rc26 (+ unreleased) @ dc5a18f (2026-11-26). Same option
 * names, same defaults, same middleware order. When you change behaviour here,
 * change it there too (and the other way round), and bump the line above together
 * with the `positioning` baseline in scripts/core-sync.json (docs/CORE-SYNC.md).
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
 *   offset           the page's --base-dropdown-offset, read on the reference (else the
 *                    floating element) when the anchor is created; 4 when unset (default) |
 *                    a number | { mainAxis, crossAxis, alignmentAxis }
 *   shouldFlip       true (default)
 *   shift            8 (default) | false — viewport padding to stay in view
 *   matchWidth       false (default) | 'min' | 'exact' | 'max' — against the reference width
 *   lockPlacement    false (default) | 'initial' (flip back to the initial placement) |
 *                    'freeze' (flip once on open, then pin)
 *   shouldAutoUpdate true (default) — follow scroll / resize (Floating UI autoUpdate)
 *   autoUpdateOptions  forwarded to autoUpdate
 *   beforeComputeCallback()  runs before every computation
 *   inheritThemeFrom element — copy its nearest [data-theme] / [data-bs-theme] /
 *                    [data-context-theme] / [data-motion] onto the floating element (the
 *                    panel's own values come back on destroy); data-theme / data-bs-theme
 *                    only up to the nearest host carrying data-context-theme
 *   platform         custom Floating UI platform (escape hatch)
 *   shouldUseFixedContainingBlock  resolve the fixed containing block from the
 *                    FLOATING element, ignoring container-type
 *   flipPadding      extra edge padding before flipping
 *   fallbackPlacements  the placements flip tries, in order (default: the opposite side)
 *   maxHeight / maxWidth  true | { padding, cap } — cap to the available space; `cap` (any
 *                    CSS length) keeps an author limit: min(cap, available)
 *   referenceWidthVar  '--name' | { name, element } — publish the reference width (px) as a
 *                    custom property before every computation (left in place on destroy)
 *   shouldRestorePlacement  destroy() also puts back the panel's own position / left / top
 *   arrow            { element, padding }
 *   placedCallback(placement), computedCallback({ x, y, placement }),
 *   driftCallback(report)  — strategy 'fixed' only, when the panel landed off target
 *   (onPlaced / onComputed / onDrift: the pre-rc26 names, still accepted)
 *   Each callback runs isolated: a throw is logged and the others still run.
 *
 * destroy() puts back the inline sizes the anchor wrote (width / min-width / max-width /
 * max-height from matchWidth, maxWidth, maxHeight) and the copied theme.
 *
 * Also: pureCss.position.findOverlayContainer(trigger) — where a portaled panel
 * mounts (the open modal <dialog> / popover around the trigger, else <body>).
 */
(function () {
  'use strict';

  var pa = (window.pureCss = window.pureCss || {});
  if (pa.position) return;

  function fui() { return window.FloatingUIDOM || null; }

  // --- composed-tree.ts --------------------------------------------------------

  // The parent element, crossing a shadow root to its host.
  function deepParent(node) {
    if (node.parentElement) return node.parentElement;
    var root = node.getRootNode && node.getRootNode();
    return typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot ? root.host : null;
  }

  // Like Element.closest, but keeps going past shadow roots into the host's tree.
  function deepClosest(el, selector) {
    for (var node = el; node; node = deepParent(node)) {
      if (node.matches(selector)) return node;
    }
    return null;
  }

  // Whether `el` is `container` itself or inside it in the composed tree (across shadow roots).
  function isDeepInside(el, container) {
    for (var node = el; node; node = deepParent(node)) {
      if (node === container) return true;
    }
    return false;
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

  // contain values that make a fixed containing block (layout or paint containment).
  var CONTAINING_CONTAIN = /\b(paint|layout|strict|content)\b/;

  // The properties in `cs` that establish a fixed-positioning containing block, as
  // "name: value" strings. Mirrors Floating UI's isContainingBlock (incl. translate /
  // scale / rotate and the WebKit filter exception) except container-type, which no
  // engine honours. contain: paint | layout | strict | content and
  // content-visibility: auto DO trap fixed descendants (measured in all three engines).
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
    if (cs.contain && CONTAINING_CONTAIN.test(cs.contain)) props.push('contain: ' + cs.contain);
    if (cs.contentVisibility === 'auto') props.push('content-visibility: auto');
    return props;
  }

  // The element position:fixed descendants of `el` are anchored to, or window.
  // Starts at the PARENT: an element is never its own containing block.
  // Walks the FLAT tree and stops at a top-layer element.
  function getFixedPositionOffsetParent(el) {
    var node = flatParent(el);
    while (node) {
      if (node === document.body || node === document.documentElement) break;
      if (fixedContainingBlockProps(getComputedStyle(node)).length > 0) return node;
      // A top-layer element (modal <dialog>, open popover) is laid out against the
      // viewport: its ancestors' transforms don't reach anything inside it.
      if (isTopLayer(node)) break;
      node = flatParent(node);
    }
    return window;
  }

  // The parent in the FLAT tree, where layout happens: a slotted node's slot first,
  // then the parent / the shadow host.
  function flatParent(node) {
    return node.assignedSlot || deepParent(node);
  }

  function isTopLayer(el) {
    try {
      return el.matches(':modal') || el.matches(':popover-open');
    } catch (e) {
      return false; // an engine without these selectors has no top layer for them
    }
  }

  // The first ancestor whose padding-box origin matches the observed drift, or null.
  function findContainingBlockCulprit(el, driftX, driftY) {
    for (var node = el; node; node = flatParent(node)) {
      if (node === document.body || node === document.documentElement) break;
      // The panel is offset by the containing block's PADDING box origin (inside its border).
      var rect = node.getBoundingClientRect();
      var style = getComputedStyle(node);
      var x = rect.x + (parseFloat(style.borderLeftWidth) || 0);
      var y = rect.y + (parseFloat(style.borderTopWidth) || 0);
      if (Math.abs(x - driftX) < 2 && Math.abs(y - driftY) < 2) return node;
    }
    return null;
  }

  // The containing-block-establishing CSS set on `el`, for a "likely culprit: has …" hint.
  function describeContainingBlockProps(el) {
    var cs = getComputedStyle(el);
    var props = fixedContainingBlockProps(cs); // includes contain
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
    // The containing block that moved the panel is an ancestor of the PANEL (portaled
    // or not); the reference's ancestors are the fallback.
    var panelParent = flatParent(opts.panel);
    var culprit = (panelParent ? findContainingBlockCulprit(panelParent, driftX, driftY) : null) ||
      findContainingBlockCulprit(opts.reference, driftX, driftY);
    return {
      driftX: driftX,
      driftY: driftY,
      culprit: culprit,
      culpritDescription: culprit ? describeElement(culprit) : 'an ancestor element (could not auto-identify)',
      culpritCss: culprit ? describeContainingBlockProps(culprit) : ''
    };
  }

  // --- overlay-container.ts ------------------------------------------------------

  // Where a portaled panel mounts: the nearest open modal <dialog> / :popover-open
  // element around `trigger` (a panel on <body> would render under the top layer and
  // be inert), else document.body. Resolve it when the panel opens.
  function findOverlayContainer(trigger) {
    var doc = (trigger && trigger.ownerDocument) || document;
    for (var node = trigger || null; node; node = deepParent(node)) {
      if (node instanceof Element && isOpenTopLayer(node)) return node;
    }
    return doc.body;
  }

  function isOpenTopLayer(el) {
    try {
      if (el.localName === 'dialog' && el.matches(':modal')) return true;
      if (el.matches(':popover-open')) return true;
    } catch (e) {
      // An engine without :modal / :popover-open has no top layer for them either.
    }
    return false;
  }

  // --- dropdown-offset.ts ------------------------------------------------------

  // The page's field → panel gap: --base-dropdown-offset, read where the panel opens
  // (the reference, else the panel), so a page can set it per section. Plain px; 4 when
  // unset or unreadable.
  var DEFAULT_DROPDOWN_OFFSET = 4;

  function readDropdownOffset(el) {
    if (!el || typeof getComputedStyle !== 'function') return DEFAULT_DROPDOWN_OFFSET;
    var value = parseFloat(getComputedStyle(el).getPropertyValue('--base-dropdown-offset'));
    return isFinite(value) ? value : DEFAULT_DROPDOWN_OFFSET;
  }

  // --- inherit-theme.ts ----------------------------------------------------------

  // The attributes a portaled layer inherits from the nearest carrier of each: the page's
  // theme (data-theme, Bootstrap's data-bs-theme) and what core mirrors onto a component
  // host — the effective scheme data-context-theme and the motion level data-motion.
  var THEME_ATTRIBUTES = ['data-theme', 'data-bs-theme', 'data-context-theme', 'data-motion'];

  // The per-instance switches: read only up to the component host once core has resolved it.
  var INSTANCE_THEME_ATTRIBUTES = { 'data-theme': true, 'data-bs-theme': true };

  // Copy the nearest theme attributes from `source` onto `target` (self or ancestor,
  // across shadow roots). Returns a restore: the panel is often reused across opens,
  // so its own attributes come back when the anchor is destroyed.
  // Above the nearest host carrying data-context-theme, data-theme / data-bs-theme are NOT
  // copied: core already folded the section's theme into that host's context, and the
  // panel's per-instance rules would win over it (a dark panel next to a light component).
  function inheritTheme(source, target) {
    var restores = [];
    var contextHost = deepClosest(source, '[data-context-theme]');
    THEME_ATTRIBUTES.forEach(function (name) {
      var themed = deepClosest(source, '[' + name + ']');
      if (themed && contextHost && INSTANCE_THEME_ATTRIBUTES[name] && !isDeepInside(themed, contextHost)) themed = null;
      var theme = themed && themed.getAttribute(name);
      if (theme == null) return;
      var previous = target.getAttribute(name);
      target.setAttribute(name, theme);
      restores.push(function () {
        if (previous === null) target.removeAttribute(name);
        else target.setAttribute(name, previous);
      });
    });
    return function () { restores.forEach(function (restore) { restore(); }); };
  }

  // --- anchor.ts -----------------------------------------------------------------

  // A throw in caller code is logged, never propagated (core's runSafely).
  function runSafely(fn, message) {
    try { fn(); } catch (e) { console.error('[pc:position] ' + message, e); }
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
    // Half the arrow sticks out past the panel edge: its height on a top / bottom edge, its width on a side.
    var size = staticSide === 'top' || staticSide === 'bottom' ? el.offsetHeight : el.offsetWidth;
    el.style[staticSide] = '-' + (size / 2) + 'px';
  }

  // Writes the size properties (width / minWidth / maxWidth / maxHeight) and remembers each
  // one's inline value from before the first write, so destroy() puts back exactly what the
  // anchor changed (a reused panel must not keep a stale max-height or width).
  function createSizeWriter(floating) {
    var original = {};
    return {
      set: function (prop, value) {
        if (!Object.prototype.hasOwnProperty.call(original, prop)) original[prop] = floating.style[prop];
        floating.style[prop] = value;
      },
      restore: function () {
        Object.keys(original).forEach(function (prop) { floating.style[prop] = original[prop]; });
        original = {};
      }
    };
  }

  // The available space in px, or min(<author cap>, <available>) when the option carries a cap.
  function capped(opt, available) {
    var px = Math.max(0, available) + 'px';
    var cap = typeof opt === 'object' && typeof opt.cap === 'string' ? opt.cap.trim() : '';
    return cap ? 'min(' + cap + ', ' + px + ')' : px;
  }

  // The middleware stack in the canonical order: offset → size → flip → shift
  // (→ maxHeight / maxWidth size → arrow). `flipEnabled` drops flip after freezing.
  function buildMiddleware(F, opts, flipEnabled, sizes, defaultOffset) {
    var middleware = [F.offset(opts.offset != null ? opts.offset : defaultOffset)];

    if (opts.matchWidth) {
      var mode = opts.matchWidth;
      middleware.push(F.size({
        apply: function (state) {
          // 'exact' pins the width; 'min' floors it; 'max' caps it.
          sizes.set(mode === 'exact' ? 'width' : mode === 'max' ? 'maxWidth' : 'minWidth', state.rects.reference.width + 'px');
        }
      }));
    }

    if (flipEnabled) {
      var flipOpts = {};
      if (opts.lockPlacement === 'initial') flipOpts.fallbackStrategy = 'initialPlacement';
      if (opts.flipPadding != null) flipOpts.padding = opts.flipPadding;
      if (opts.fallbackPlacements) flipOpts.fallbackPlacements = opts.fallbackPlacements;
      middleware.push(F.flip(flipOpts));
    }

    var shift = opts.shift != null ? opts.shift : 8;
    if (shift !== false) middleware.push(F.shift({ padding: shift }));

    // Height cap: scroll internally instead of overflowing.
    if (opts.maxHeight) {
      middleware.push(F.size({
        padding: typeof opts.maxHeight === 'object' ? opts.maxHeight.padding : undefined,
        apply: function (state) {
          sizes.set('maxHeight', capped(opts.maxHeight, state.availableHeight));
        }
      }));
    }

    // Width cap: a resizable panel can't overflow the viewport horizontally.
    if (opts.maxWidth) {
      middleware.push(F.size({
        padding: typeof opts.maxWidth === 'object' ? opts.maxWidth.padding : undefined,
        apply: function (state) {
          sizes.set('maxWidth', capped(opts.maxWidth, state.availableWidth));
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

    var restoreTheme = opts.inheritThemeFrom ? inheritTheme(opts.inheritThemeFrom, floating) : undefined;

    var ownPlacement = opts.shouldRestorePlacement
      ? { position: floating.style.position, left: floating.style.left, top: floating.style.top }
      : undefined;
    floating.style.position = strategy;
    floating.style.left = '0';
    floating.style.top = '0';

    var widthVar = typeof opts.referenceWidthVar === 'string'
      ? { name: opts.referenceWidthVar, element: floating }
      : opts.referenceWidthVar;
    // The reference as an element (a virtual one's contextElement), when there is one.
    var referenceElement = reference instanceof Element ? reference : reference && reference.contextElement;

    // The callbacks by core's rc26 names; the pre-rc26 on* names still work.
    var placedCallback = opts.placedCallback || opts.onPlaced;
    var computedCallback = opts.computedCallback || opts.onComputed;
    var driftCallback = opts.driftCallback || opts.onDrift;

    // Mutable so lockPlacement: 'freeze' can pin the first resolved placement.
    var placement = opts.placement || 'bottom-start';
    var flipEnabled = opts.shouldFlip != null ? opts.shouldFlip : true;
    var sizes = createSizeWriter(floating);
    // No offset given: the page's field → panel gap (--base-dropdown-offset), read once where it opens.
    var defaultOffset = opts.offset == null ? readDropdownOffset(referenceElement || floating) : 0;
    var middleware = buildMiddleware(F, opts, flipEnabled, sizes, defaultOffset);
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
      if (widthVar && referenceElement) {
        widthVar.element.style.setProperty(widthVar.name, referenceElement.getBoundingClientRect().width + 'px');
      }
      if (opts.beforeComputeCallback) runSafely(opts.beforeComputeCallback, 'anchor beforeComputeCallback threw');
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
          middleware = buildMiddleware(F, opts, false, sizes, defaultOffset);
        }
        // Each callback is isolated: one that throws is logged and the others still run.
        if (placedCallback) runSafely(function () { placedCallback(res.placement); }, 'anchor placedCallback threw');
        if (computedCallback) runSafely(function () { computedCallback({ x: res.x, y: res.y, placement: res.placement }); }, 'anchor computedCallback threw');
        // Drift is a position:fixed diagnosis: an absolute panel is MEANT to sit in its offset parent.
        if (driftCallback && reference instanceof Element && strategy === 'fixed') {
          // Measure in the frame x / y were computed in: the effective platform's offset
          // parent (Floating UI's own already accounts for a transformed ancestor; measuring
          // against the viewport there reported a panel that sat on target).
          var report = function (offsetParent) {
            if (isDestroyed) return;
            var frame = offsetParent instanceof Element ? offsetParent : window;
            var drift = detectFixedDrift({ panel: floating, reference: reference, expectedX: res.x, expectedY: res.y, offsetParent: frame });
            if (drift) runSafely(function () { driftCallback(drift); }, 'anchor driftCallback threw');
          };
          var frameSource = effectivePlatform || F.platform;
          var offsetParent = frameSource.getOffsetParent ? frameSource.getOffsetParent(floating) : window;
          if (offsetParent && typeof offsetParent.then === 'function') offsetParent.then(report, function () { report(window); });
          else report(offsetParent);
        }
      }).catch(function (error) {
        // computePosition itself rejected (a detached reference, a throwing platform hook).
        console.error('[pc:position] anchor: computing the position failed', error);
      });
    };

    var cleanup;
    if (opts.shouldAutoUpdate != null ? opts.shouldAutoUpdate : true) cleanup = F.autoUpdate(reference, floating, run, opts.autoUpdateOptions);
    else run();

    return {
      update: run,
      destroy: function () {
        if (isDestroyed) return;
        isDestroyed = true;
        if (cleanup) cleanup();
        cleanup = undefined;
        if (restoreTheme) restoreTheme();
        sizes.restore();
        if (ownPlacement) Object.assign(floating.style, ownPlacement);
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
    findOverlayContainer: findOverlayContainer,
    readDropdownOffset: readDropdownOffset,
    deepParent: deepParent,
    deepClosest: deepClosest,
    isDeepInside: isDeepInside,
    // the pre-rc26 names
    composedParent: deepParent,
    composedClosest: deepClosest
  };
})();
