# Changelog

All notable changes to `@keenmate/pure-css` are documented here. Format based on
[Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

## [2.0.0-rc05] — 2026-10-26

Mirrors `@keenmate/base-css-variables` 2.1.0.

### Added

- **`--base-container-narrow` / `--base-container-medium` mirrored** (`480px` / `768px`) — the
  lines for a component's own width (below narrow = narrow, below medium = medium, else wide) that
  web-components-core's responsive rules read at the element; from base-css-variables 2.1.0.
- **`--base-dropdown-offset` mirrored** (`$base-dropdown-offset: 4px`) — the field → panel gap
  for dropdowns and anchored popovers, from base-css-variables 2.0.1.
- **`--base-touch-target-min` mirrored** (`$base-touch-target-min: 44px`) — the minimum tappable
  size on touch / coarse-pointer devices (Apple HIG, WCAG 2.5.5), from base-css-variables 2.0.2.
- **Overlay stack: `pureCss.overlay.open(el, opts)`.** Every overlay (modal, dialog, drawer, side
  panel, popover) opens as a layer and gets the same behaviour: ONE Esc listener closes only the
  topmost layer (a menu / popover that handles Esc itself calls `preventDefault()` and the stack
  skips it); a press outside closes layers from the top down until one contains it; `lockScroll`
  layers share one ref-counted page lock; `trapFocus` layers keep Tab inside; on close focus goes
  back to the `trigger` (or what was focused at open), and the trigger gets `aria-expanded`. Options:
  `modal` (= lockScroll + trapFocus), `lockScroll`, `trapFocus`, `closeOnEsc`, `closeOnOutside`,
  `trigger`, `inside`, `initialFocus`, `returnFocus`, `canClose`, `onClose(reason)`,
  `group` (opening closes the other open layers of the group, except the ones it was opened
  from; group `'menu'` = one open menu at a time, and any layer opening closes the open menus),
  `raise` (lift an element moved to `<body>` above the layer it was opened from). Closing a layer
  closes the layers opened from inside it. Returns a handle `{ el, close(reason), isTop() }`; also
  `close(el)`, `isOpen(el)`, `get(el)`, `top()`, `count()`, `closeGroup(name)`. Elements marked
  `data-pc-overlay-ignore` (menus moved to `<body>` that aren't layers) count as inside. Emits
  `overlay:open` / `overlay:close` on the event bus.
- **`pureCss.menus.open(panel, trigger, opts)`** — how a menu opens: a `{ group: 'menu', raise:
  true }` layer placed with `position.anchor()` (or, without Floating UI, a fixed spot under the
  trigger that follows scroll / resize, or your `place()`). Options `placement` (`'bottom-start'`),
  `offset` (4), `matchWidth`, `anchor` (more anchor options), `portal` (while open the panel lives
  in the open modal `<dialog>` / popover around the trigger, else `<body>`, and goes back on
  close), `onClose(reason)`. Closes itself (`'detached'`) when the trigger stops rendering.
  Returns the layer handle. The fit flyout and More menu use it; so can a framework's menus.
- **`pureCss.menus`** also bridges menus that aren't overlay layers: `register(close)` +
  `closeOthers(close)` on open closes the registered menus and the open `'menu'` layers; a
  `'menu'` layer opening closes the registered menus.
- **Menus and the web components close each other.** The overlay stack joins
  `@keenmate/web-components-core`'s `km-overlay-activate` event (its "one open at a time"
  channel): every layer that opens announces itself in the default group, so an open
  multiselect / date picker / command palette dropdown closes; their activations close our open
  menus. `ALL_GROUPS` (`dismissAllOverlays()`) is `Symbol.for('km-overlay-all-groups')` from core
  rc18; components on older core create a per-bundle Symbol, recognised by its description. An
  activation whose `detail.ancestors` (core rc19) contains our source leaves our menus open.
  `pureCss.overlay.announce()` for code that opens something without the stack.
- **One scroll lock with the web components.** `overlay.lockBodyScroll()` shares its state with
  web-components-core's (rc18 / rc19) on `globalThis[Symbol.for('km-scroll-lock')]` =
  `{ count, saved: { scrollX, scrollY, style, body? } | null }`: a pure-css modal and a web
  component's fullscreen sheet hold one count, whoever locks first pins the body, whoever releases
  last restores it. The pin is core's: `position: fixed` + `top` / `left` at minus the scroll
  offset, `right: 0`, `width: 100%`, `overflow: hidden` (iOS-safe), `padding-right` grown by the
  scrollbar width so the content doesn't jump, and the jump back is instant. The release restores
  the body that was pinned (`saved.body`), so a page that swapped `<body>` meanwhile isn't left with
  a fixed old body or a stripped new one. New `overlay.isScrollLocked()`. (Replaces the unreleased
  rc05 lock's `data-pc-scroll-locked` attribute, which core couldn't see.)
- **`position.js`: `pureCss.position.anchor(floating, reference, opts)`.** Places a floating panel
  against its trigger and keeps it there (flip, shift, follow scroll / resize, width matching,
  height / width caps, arrow, placement lock, fixed-containing-block handling and drift report).
  A port of web-components-core's `anchor()` (1.0.0-rc19, unreleased, @ 65d3a22): same options,
  defaults and middleware order, so the shell and the web components place panels the same way.
  Callbacks are core rc19's `onPlaced` / `onComputed` / `onDrift`, each isolated (a throw is
  logged, the others still run); `onDrift` is for `strategy: 'fixed'` only and measures in the
  frame Floating UI computed in. Fixed containing blocks include `contain: paint | layout |
  strict | content` and `content-visibility: auto` (not `container-type`), found on the flat tree
  (through `<slot>`s) and never past a top-layer element. `inheritThemeFrom` copies `data-theme`
  and `data-bs-theme` and gives the panel its own back on `destroy()`. Also
  `pureCss.position.findOverlayContainer(trigger)`: the open modal `<dialog>` / popover around a
  trigger, else `<body>`; the fit flyout and More menu mount there on open, so they work inside a
  modal dialog. Needs
  **`src/js/vendor/floating-ui.min.js`**: Floating UI 1.8.0 (MIT), the version core pins,
  vendored unmodified. Load order: `vendor/floating-ui.min.js` → `pure-css.js` → `position.js`
  → engines.
- **Sidebar drawer: `sidebar-drawer.js`** (`pureCss.components.sidebarDrawer`: open / close /
  toggle / isOpen / isDrawerMode). The mobile and desktop-overlay sidebar drawer as an overlay layer:
  page lock, Esc, tap on the scrim, the burger gets `active` + `aria-expanded` and focus back;
  crossing the mobile breakpoint closes it. Desktop hide / icon-collapse stays app logic
  (`isDrawerMode()` picks the branch). Until now every consumer wrote this itself.
- **`pureCss.viewport.breakpoint`** — the layout bucket by window width: `'mobile'` (≤ 768),
  `'tablet'` (≤ 1024), `'desktop'`; the same lines as the CSS `@media` rules and the same name and
  meaning as web-components-core's `env.breakpoint`. `viewport:breakpoint` fires only when the
  bucket flips. The lines come from `config.mobileBreakpoint` / `config.tabletBreakpoint` (new),
  read from the compiled `--pc-breakpoint-mobile` / `--pc-breakpoint-tablet` (new) — the value
  pure-css's own `@media` rules use — else `--base-breakpoint-*`, else 768 / 1024.
  `sidebar-drawer.js` and `sidebar-resize.js` use it instead of their own width checks. For "what
  kind of device", keep using `pureCss.device.class`.
- **Contract tokens from base-css-variables rc06 / rc07**, mirrored into `variables/_base.scss` and
  emitted: `--base-breakpoint-mobile` / `-tablet` (from `$base-breakpoint-*`, which now drive
  `$mobile-breakpoint` / `$tablet-breakpoint`, so one value sets the `@media` rules and both
  variables), `--base-drop-target-bg` / `-bg-active` / `-border-color`, `--base-loader-icon` /
  `-rotate` / `-duration` / `-size`, `--base-scroll-behavior`, `--base-tree-indent`.
- **Reduced motion, as the contract:** under `prefers-reduced-motion: reduce` the
  `--base-duration-*` tokens are `0s`, `--base-scroll-behavior` is `auto` and the loader slows to
  `1.5s`. pure-css never emitted this block before, so its durations ignored the preference.
- **Motion levels, as the contract (rc08):** `data-motion="none | snappy | smooth"` on any element
  (`<html>`, a section, a component) sets the four `--base-duration-*` speeds and
  `--base-scroll-behavior` for its subtree; the nearest one wins. web-components-core's `motion`
  attribute writes the same `data-motion`, so on a pure-css page it now has rules to land on.
  Reduced motion applies to every `[data-motion]` element too and wins over all levels. Emitted
  by `output-base-css-variables` (at the root, after `:root`), so themes that include the mixin
  get them as well.
- **Named shell z-index tiers**: `$z-index-sidebar-scrim` (1040), `$z-index-sidebar` (1050, the
  drawer and the icon-collapse rail), `$z-index-navbar-popup` (navbar + 10, the fit flyout and More
  menu). The scale comment in `variables/_system.scss` lists the full page-level order including
  pure-admin's panel tiers. Same values as before.

### Changed

- **DEPRECATED: `--pc-mobile-breakpoint`** → `--pc-breakpoint-mobile`, so the name matches its
  contract token `--base-breakpoint-mobile` like every other `--pc-*` / `--base-*` pair. The old
  name is still emitted (pure-admin, keen-pure-admin and keen-docs read it) and goes in a later
  release.
- **`lockBodyScroll()` is iOS-safe.** It pins `<body>` with `position: fixed` (iOS Safari ignores
  `overflow: hidden` for touch scrolling) and puts the page back at the same scroll position on
  release; still ref-counted. If the page scrollbar disappears (no `scrollbar-gutter: stable`), its
  width is padded back. `overlay.isScrollLocked()` tells whether a lock is held (see "One scroll
  lock with the web components").
- **Navbar dropdown, fit flyout and More menu close on Esc and stop it there** (`preventDefault`),
  so an overlay under them stays open; the fit flyout and More menu didn't close on Esc before.
- **BREAKING (SCSS): `$z-index-base` and `$z-index-sidebar-fixed` removed** (never used);
  `$z-index-sidebar` is now the sidebar-over-content tier (1050, was an unused 2000).
- **Default primary is blue-500 `#3b82f6`** (`$base-primary-color`, was Corporate's sky
  `#0ea5e9`), as in the contract. Sky read too light as text and on its own tint, and the
  derived primary text (`--pc-primary-text-color`, 45% toward black) turned teal-grey; blue keeps
  its hue. Everything derived from the primary follows (hover / active, tints, `.text-primary`,
  selected / focused item states, focus borders); native controls' `accent-color` too. Themes
  that set `$base-primary-color` (all pure-admin themes) are unaffected; the rest of the default
  theme stays Corporate.

### Fixed

- **`hidden` always hides.** The reboot adds `[hidden] { display: none !important; }`. The
  browser's own rule lost to any component that sets `display`, so `<button class="pa-btn" hidden>`
  stayed visible (inline-flex).
- **Fit flyout "•••" shows when it's open.** The open state (`aria-expanded="true"`) used the
  same `--pc-hover-bg` as hover, so it looked identical; it now uses `--base-active-bg`. Both
  states also drop their literal `rgba(0,0,0,…)` fallbacks, which the contract check flagged
  (`--base-hover-bg` is derived) and which were near-invisible in dark mode.
- **Menus are overlay layers: one open at a time, never hidden behind a panel.** The fit
  flyouts ("•••"), the navbar More menu and the navbar dropdowns now open as non-modal
  `pureCss.overlay` layers in group `'menu'`, instead of each handling Esc and outside clicks
  itself. Fixed along the way:
  - a second flyout opened next to the first (each trigger's click stopped propagation), and
    Esc closed only one of them;
  - a "•••" menu opened inside a modal or side panel rendered **behind** it (the panel moved to
    `<body>` kept the navbar-popup z-index, 4010) and couldn't be clicked; it is now lifted
    above the layer it was opened from;
  - Esc order inside a panel or modal no longer depends on every menu calling `preventDefault()`:
    the stack closes the top layer only;
  - a "•••" or More menu near the bottom or edge of the window ran off screen; with Floating UI
    loaded it now flips and shifts to stay visible (`pureCss.position.anchor`), and it follows
    the trigger on scroll. In RTL, `bottom-end` aligns to the trigger's left edge.

  Behaviour change: Esc in a navbar dropdown closes one level per press (the submenu, then its
  parent) instead of all of them.
- **`overlay.observeKeyboardInset()` cleanup** cancels a pending frame, which could re-apply the
  inline height after the panel closed (same fix as web-components-core's).
- **Synced with web-components-core 1.0.0-rc26** (positioning, scroll lock, keyboard inset,
  device + breakpoint; the overlay channel reviewed, unchanged):
  - **scroll lock:** `<html>` also gets `overflow-x: hidden` while locked (saved in the shared
    state as `saved.rootStyle`), so a page wider than a phone screen doesn't keep the browser
    zoomed out under a sheet. The body padding is the scrollbar that pinning really removed (root
    `clientWidth` after − before), not `innerWidth − clientWidth`, which on a zoomed-out phone page
    is the horizontal overflow;
  - **`overlay.observeKeyboardInset()`** skips frames while the user has pinch-zoomed, uses the
    panel's own window (an iframe panel), and its cleanup puts back the inline `height` / `top` the
    panel had instead of clearing them;
  - **`device.class`:** a touch device's short side is `min(viewport width, screen short side)`,
    so a soft keyboard shrinking the viewport can't turn a landscape tablet into `mobile` mid-typing;
  - **`pureCss.position.anchor()`:** a portaled panel also inherits `data-context-theme` /
    `data-motion`, and `data-theme` / `data-bs-theme` stop at the nearest host carrying
    `data-context-theme` (no mixed theme); the default `offset` is `--base-dropdown-offset`
    (new `position.readDropdownOffset(el)`), which `menus.open()` now uses too instead of a fixed 4;
    new options `fallbackPlacements`, `maxWidth` / `maxHeight` `{ cap }`, `referenceWidthVar`,
    `shouldRestorePlacement`; `destroy()` puts back the inline sizes it wrote; callbacks take core's
    names `placedCallback` / `computedCallback` / `driftCallback` (`onPlaced` / `onComputed` /
    `onDrift` still work). **Breaking:** `lockPlacement: true` is now `'initial'`
    (`'initial' | 'freeze' | false`, as in core);
  - **breakpoint lines:** when neither `--pc-breakpoint-*` nor `--base-breakpoint-*` is readable
    yet at init (a stylesheet still loading), they're read once more on window `load` and
    `viewport.breakpoint` re-resolved.

### Internal

- **What pure-css ports from web-components-core is tracked: `scripts/core-sync.json` +
  `npm run check:core-sync`** (the same script as svelte-treeview's). Each port — positioning,
  scroll lock, overlay coordination, keyboard inset, device / breakpoint — lists its core sources
  and the core commit it was last reviewed against; the check lists the core commits since.
  Routine and status in `docs/CORE-SYNC.md`. `npm run check` runs it as rule R10: a port core
  changed since its review blocks publishing.
- **Dev server serves `/dist/*` straight from disk** (`vite.config.ts`, no-store). Vite's CSS cache
  and a watcher that missed sass rewriting `dist/` meant a running server kept the OLD bundle after
  `npm run build`, and the e2e suite passed against it.
- **Pre-publish gate: `scripts/check-conventions.mjs`** (`npm run check`, `make check`; run by
  `/publish` step 7). Checks everything since the last published `v*` tag: naming (`pc-*` BEM,
  `--base-*` / `--pc-*`, `data-pc-*`, bus events), `var()` reads and their `--base-*` fallbacks,
  `dist/` and catalog freshness, `--base-*` name parity and fallback values against
  base-css-variables (`check-base-parity.mjs` + `base-contract-check` on the compiled CSS),
  CHANGELOG / version state, and new duplicate declarations in the bundle. Line rules fail only on
  lines changed since the tag. The `/verify` command adds the judgment review on top.
- **`build-catalog.mjs --check`** reports a stale `components.json` / `COMPONENTS.md` without
  writing them.
- **e2e** (101 tests):
  - `menus.spec.ts`: menus as layers (one open, Esc order, menus inside a panel / modal on
    top, the registry bridge, touch submenus, the More menu), `km-overlay-activate` with a
    web-component stand-in, menu placement and its no-Floating-UI fallback;
  - `overlay.spec.ts`: the layer stack, the shared scroll lock, the keyboard inset;
  - `position.spec.ts`: `anchor()` options in a real browser (defaults, offset, flip / shift,
    matchWidth, maxHeight, freeze, autoUpdate / destroy, arrow, theme, containing block + drift);
  - `core-interop.spec.ts`: bundles the **real** `../web-components-core` scroll lock and
    overlay coordination at test time and runs them with pure-css in one page (all 4 lock /
    release orders, menus ↔ core overlays, `dismissAllOverlays()`). Skips with a reason when
    the sibling checkout is missing;
  - `viewport-breakpoint.spec.ts`: buckets, flip-only event, drawer closes on a mobile crossing.
- **Demo:** `demo/fit-flyout.html` — two live fit toolbars with the "•••" flyout;
  `demo/menus-overlays.html` — every menu and overlay on one page (navbar More + dropdowns,
  "•••" on the page / in a side panel / in a modal, a registry-only "legacy" menu) with a live
  readout of the layer stack and a scenario checklist.

## [2.0.0-rc04] — 2026-10-21 [PUBLISHED]

Mirrors `@keenmate/base-css-variables` 2.0.0-rc03 (the full role contract); `check-base-parity`
passes at 183 tokens and every new value matches the contract.

### Changed — breaking

- **`--base-highlighted-*` is `--base-selected-*`** (`-bg`, `-bg-hover`, `-text-color`, `-outline`),
  no aliases — the item-state model is now *focused* (the cursor item), *selected* (the click /
  Ctrl / Shift-click set) and *checked* (the checkbox tick, no row tokens).
- **Text on fills is derived.** The 15 `--base-on-<role>-text-color` / `--base-on-palette-N-text-color`
  defaults were hand-set (almost all `#ffffff`, 2.1:1 on amber); they are now black or white,
  whichever reads better on the fill by APCA, computed in CSS from the fill (`base-on-fill-text()`
  in `variables/_base.scss`), so a fill changed at runtime brings its text along. Success, warning,
  info and palette 1 / 3 get black text by default. A theme hand-sets one only for a fill near the tie.
- **`.text-primary`, `.text-secondary` and links use the role's foreground colour**, the new
  `--pc-primary-text-color` / `--pc-secondary-text-color` (from `--base-<role>-text-color`: the fill
  45% toward black in light, 25% toward white in dark), not the fill itself — sky blue on white was
  2.8:1. `--pc-link-color` follows.
- **The default surfaces and body text have a dark value**, like the contract: `--base-page-bg`
  `light-dark(#f8f9fa, #0f172a)`, `--base-main-bg` `light-dark(#ffffff, #1e293b)`,
  `--base-text-color-1` `light-dark(#334155, #f1f5f9)`. Bare pure-css still renders light (it sets
  `color-scheme: light`); with `color-scheme: dark` it now gives a whole dark page instead of white
  surfaces with dark-mode borders, hovers and inputs. Every `--base-*` colour now resolves exactly
  as in the contract in both modes. Themes set their own values and are unaffected.
- **Four default fills one shade darker** so white text passes: danger `#ef4444` → `#dc2626`,
  palette 5 `#7c3aed`, 6 `#4f46e5`, 8 `#0369a1`.

### Added

- **Every role has the same token set**: `--base-<role>-color-active` and `-bg-subtle-hover` for
  success / danger / warning / info, `--base-secondary-color-active` / `-bg-subtle(-hover)`, and
  `--base-primary-text-color` / `--base-secondary-text-color`. All derived.
- **`--base-disabled-opacity: 0.65`** — one fade for every disabled control; `$opacity-disabled`
  reads it.

- **`--pc-text-color-3` / `--pc-text-color-4` and `.text-subtle` / `.text-faint`.** The `--pc-*`
  text hierarchy now mirrors all four `--base-text-color-*` steps (1 body, 2 muted, 3 subtle —
  hints, metadata, timestamps, 4 faint — disabled), each with a utility: `.text-body`,
  `.text-muted`, `.text-subtle`, `.text-faint`. pure-admin-core already read
  `--pc-text-color-3` in five places (settings hints, sheet labels and legal text, table item
  descriptions); it was never defined, so those rendered in the parent's colour.

### Changed

- **Placeholders use text step 3** (base-css-variables 2.0.0-rc03): `--base-input-placeholder-color`
  is `var(--base-text-color-3)`, the same tone as a field's icons (was step 4, 2.1:1 on Corporate's
  white input). Step 3 now covers icons, metadata, paths, placeholders and hints; step 4 is
  disabled / decorative. The sidebar search placeholder reads the token (was step 2 at 50% opacity).
- **Role text colours have a dark value.** `--base-success|danger|warning|info-text-color` are
  `light-dark()` pairs mirroring the contract (`#155724` / `#34d399`, `#721c24` / `#f87171`,
  `#856404` / `#fbbf24`, `#0c5460` / `#22d3ee`); `.text-success` etc. were 1.3–2.7:1 on dark
  surfaces.

### Removed

- **BREAKING: `--pc-text-strong`, `--pc-text-secondary`, `--pc-text-tertiary`.** A second text
  scale (85 / 70 / 55% of `--pc-text-color-1` mixed into transparent) that pure-css never used
  and that duplicated the `--pc-text-color-*` steps. Use `--pc-text-color-1` / `-2` / `-3`.
  `--pc-surface-hover` / `--pc-surface-track` stay.

## [2.0.0-rc03] — 2026-10-18 [PUBLISHED]

### Changed

- **Native form controls take the theme's primary.** `reboot.css` sets
  `html { accent-color: var(--pc-primary-color) }`, so unstyled checkboxes, radios, range sliders
  and progress bars stop using the browser's blue (e.g. cobalt2's radios rendered blue next to its
  yellow checkboxes). Controls drawn with `appearance: none` are unaffected; `component-reset.css`
  still resets `accent-color` to `auto` inside web components.

## [2.0.0-rc02] — 2026-10-18 [PUBLISHED]

### Added

- **Logical border and radius utilities: `.border-start`, `.border-end`, `.border-start-0`,
  `.border-end-0`, `.rounded-start`, `.rounded-end`.** They follow the writing direction
  (`border-inline-*`, `border-{start|end}-{start|end}-radius`), so they mirror under
  `dir="rtl"` like the logical spacing utilities (`ms-*` / `me-*`).
- **Logical spacing on both scales: `.ms-*`, `.me-*`, `.ps-*`, `.pe-*`** (margin / padding
  inline start / end), numeric `0-6 | 8 | 10 | 12 | 16 | 20` **and** semantic
  `0 | xs | sm | md | base | lg | xl | 2xl`, plus `.ms-auto` / `.me-auto`. Previously only the
  semantic `ms/me/ps/pe` existed (in pure-admin-core, without `!important`); they now live here
  with `!important` like every other spacing utility.

### Changed

- **`.font-family-mono` / `.font-family-system` read the theme's font tokens** —
  `var(--base-font-family-mono)` / `var(--base-font-family)` instead of hard-coded stacks. Visible:
  `.font-family-mono` was `"Courier New", Courier, monospace` and now matches the framework's
  own code text (`SFMono-Regular, Menlo, Consolas, …` by default) and follows a theme's font
  choice. `.font-family-sans` / `-serif` have no token and are unchanged.
- **BREAKING: `--pc-*` role colours end in `-color`**, like the `--base-*` contract they mirror
  (`--base-success-color` → `--pc-success-color`). `--pc-primary` / `-hover` / `-active` →
  `--pc-primary-color` / `-color-hover` / `-color-active`; `--pc-secondary`, `--pc-success`,
  `--pc-warning`, `--pc-danger`, `--pc-info` → `--pc-<role>-color`. 2.0.0-rc01 renamed only the
  derived names (`--pc-<role>-text-color`), leaving `--pc-success` next to `--pc-success-text-color`.
  The tints (`--pc-primary-bg-subtle[-hover]`) and `--pc-<role>-text-color` are unchanged. Search
  your CSS for `var(--pc-(primary|secondary|success|warning|danger|info)` and add `-color`.

- **`.mx-*` / `.px-*` / `.mx-auto` use `margin-inline` / `padding-inline`** instead of
  left + right. Same result (both sides), logical like the rest.

### Removed

- **BREAKING: the physical inline-side spacing utilities — `.ml-*`, `.mr-*`, `.pl-*`, `.pr-*`**
  (both scales, plus `.ml-auto` / `.mr-auto`). They didn't mirror under `dir="rtl"`. Rename
  `ml` → `ms`, `mr` → `me`, `pl` → `ps`, `pr` → `pe` with the same suffix (`.ml-2` →
  `.ms-2`, `.mr-auto` → `.me-auto`); in LTR they render identically. Inline sides are now
  logical-only across spacing, borders and radii.

- **BREAKING: the physical inline-side border and radius utilities — `.border-left`,
  `.border-right`, `.border-left-0`, `.border-right-0`, `.rounded-left`, `.rounded-right`.**
  They didn't mirror under `dir="rtl"`, so an accent border or a joined control's rounded
  corners landed on the wrong side in RTL. Replace with the logical classes above:
  `-left` → `-start`, `-right` → `-end` (in LTR they render identically). Top / bottom
  variants are unchanged.

## [2.0.0-rc01] — 2026-10-16 [PUBLISHED]

### Added

- **Secondary is now a full role.** New `--pc-secondary` token (live reference
  to `--base-secondary-color`) plus `.bg-secondary`, `.text-on-secondary` and
  `.surface-secondary`, matching primary / success / warning / danger / info.
- **`.text-muted`** — the muted / subdued body-text utility
  (`--pc-text-color-2`).
- **Item-state `--base-*` tokens** mirrored from `@keenmate/base-css-variables`:
  `--base-highlighted-bg` / `-bg-hover` / `-text` / `-ring` and
  `--base-focused-bg` / `-text` / `-ring`, plus `--base-ring-width` (the ring
  thickness consumers inset the outline by) (`$base-highlighted-*` / `$base-focused-*` /
  `$base-ring-width`) — the shared highlighted (Ctrl/Shift-click set) and
  focused (keyboard-cursor, inset outline ring) look for list options, tree rows
  and grid rows. Primary-derived defaults track `--base-primary-color` live.
- **Input focus halo tokens** mirrored from `@keenmate/base-css-variables` 2.0.0-rc02:
  `--base-input-shadow-color-focus` (5% of `--base-primary-color`) and `--base-input-box-shadow-focus`
  (`0 0 0 3px` of it), via `$base-input-shadow-color-focus` / `$base-input-box-shadow-focus`. The
  halo around a focused field no longer has to borrow the `--base-primary-bg-subtle` fill tint.
- **Footer text tokens + `.pc-footer__muted`.** The shell footer had a background and border
  token but nothing for text, so secondary lines borrowed page utilities (`.text-secondary` /
  `.text-muted`) tuned for the page surface — grey on a coloured footer (1.3–2.7:1 in several
  themes). `.pc-layout__footer` now reads optional `--pc-footer-text` (falls back to
  `--base-text-color-1`, as before), and `.pc-footer__muted` gives secondary footer text
  (version, build) `--pc-footer-text-secondary`, falling back to 80% of the footer's own text
  colour — readable on any footer background without theme changes.
- **Fit: `data-pc-fit-group="name"`** — slots sharing a group name degrade together, in one
  step, so a mirrored pair (a pager's First + Last, toolbar ends) never ends up lopsided.

### Changed

- **BREAKING (Sass): the variable vocabulary is one configurable module — no more `@import`.**
  `variables/_index.scss` `@forward`s `base` / `typography` / `spacing` / `colors` / `layout` /
  `system`; `_colors` and `_typography` `@use 'base'`; `_base-css-variables.scss`
  `@use 'variables/index' as *`. Sass deprecated `@import` (Dart Sass 3 removes it); pure-css now
  compiles with zero deprecation warnings, and every `dist/css` artifact is byte-identical. A theme
  configures it once, before anything else loads it:
  `@use '@keenmate/pure-css/scss/variables' with ($base-primary-color: #4f46e5);` — every later
  `@use` gets that configured instance, and the derived `!default`s compute from the overrides.
  The old layer recipe — `$base-*` set, then `@import 'base-css-variables'` — now fails to compile
  ("both define a variable"), and `@import`-ing the bundle ignores the override: themes must move
  to `@use … with` (keen-docs themes included). Fixes a silent bug of the `@import`
  pipeline: the shell partials (navbar, sidebar, layout) loaded the variables as a separate module
  and ignored theme overrides, so e.g. a theme's sidebar width, footer height or primary colour
  never reached them.
- **Control outlines are no longer the divider** (base-css-variables 2.0.0-rc02):
  `$base-input-border-color` / `--base-input-border-color` mixes `--base-text-color-1` 45% (light) /
  35% (dark) into `--base-main-bg` — about 2–3.4:1 against the surface, was the 1.2–1.9:1
  `--base-border-color` hairline — and `--base-checkbox-border-color` follows it.
  `--base-border-color` stays the quiet divider. Visible change: field outlines get darker.
- **BREAKING: `.text-secondary` is now the secondary role colour**
  (`--pc-secondary`, `#6c757d`), not muted text. Migrate muted usages
  `.text-secondary` → `.text-muted`. Visually the two greys are close in the
  default light theme, but `.text-muted` follows the theme's text hierarchy
  (dark mode) while the role colour does not.
- **BREAKING: palette slots renamed `color-N` → `palette-N`** in every layer, in
  sync with `@keenmate/base-css-variables` 2.0.0: `$base-color-N` → `$base-palette-N`,
  `$color-N` → `$palette-N`, `--base-color-N` → `--base-palette-N`, `--pc-color-N` →
  `--pc-palette-N`; the text pair is now `$base-on-palette-N-text-color` / `$on-palette-N-text-color` /
  `--base-on-palette-N-text-color` / `--pc-on-palette-N-text-color` (was `…color-N-text`). The numbered slots are unordered
  categorical colours, not a scale like `--pc-text-color-1…4`. No aliases — themes
  that set `$color-N` / `$base-color-N` must rename (an old name is silently ignored
  and the slot falls back to the Corporate default). Utility class names
  (`.text-color-N`, `.bg-color-N`, `.surface-color-N`, …) are unchanged.

- **BREAKING: `$base-<role>-bg-light` / `$<role>-bg-light` / `--base-<role>-bg-light` removed —
  `-bg-subtle` is the single role tint** (base-css-variables 2.0.0). `$base-<role>-bg-subtle`
  and `$base-<role>-border` now default to `color-mix(var(--base-<role>-color, …))` (tint 10% light
  / 20% dark via `light-dark()`), so they track a runtime role-color override. Themes set
  `$base-<role>-bg-subtle` instead of `-bg-light`.
- **BREAKING: names state their type** (base-css-variables 2.0.0): `$base-ring-width` →
  `$base-outline-width`, `$base-highlighted-ring` / `$base-focused-ring` → `-outline`,
  `$base-highlighted-text` / `$base-focused-text` → `-text-color`, `$base-input-color` →
  `$base-input-text-color`, `$base-input-clear-color` / `-clear-bg-hover` → `$base-input-icon-color` /
  `-icon-bg-hover`, `$base-<role>-text` → `$base-<role>-text-color`, `$base-text-on-<role>` →
  `$base-on-<role>-text-color`; framework `$<role>-text` → `$<role>-text-color`; emitted
  `--pc-<role>-text` → `--pc-<role>-text-color`. `--base-tooltip-color` (a duplicate) is gone.
- **BREAKING: `accent` → `primary`** (base-css-variables 2.0.0): `$base-accent-color[-hover|-active]`
  → `$base-primary-color[-hover|-active]`, `$base-accent-color-light[-hover]` →
  `$base-primary-bg-subtle[-hover]`, `$base-text-color-on-accent` → `$base-on-primary-text-color`;
  framework vars `$accent-color` → `$primary-color`, `$accent-light` → `$primary-bg-subtle`,
  `$accent-hover` → `$primary-bg-subtle-hover`; emitted `--pc-accent` → `--pc-primary`,
  `--pc-accent-light` → `--pc-primary-bg-subtle`, `--pc-accent-hover` →
  `--pc-primary-bg-subtle-hover`. The `--base-primary-*` alias emission is gone. Renamed by
  *meaning*: `--pc-accent-hover` was always the low-alpha tint, not a darker hover.
- **`--pc-primary-bg-subtle[-hover]` read `--base-primary-bg-subtle[-hover]`** (base-css-variables
  2.0.0), whose default is now mode-aware 10% / 20% (hover 15% / 30%) — was a private
  `color-mix(--pc-primary 5%)` that ignored a theme's `$base-primary-bg-subtle`. pure-admin and the
  web components now show the same primary tint.
- **`$base-shadow-color` defaults to `light-dark(15%, 40% black)`** and `$base-dropdown-box-shadow`
  to `0 8px 16px var(--base-shadow-color, …)`, so a shadow-color override reaches the dropdown.
- **New `--pc-primary-hover` / `--pc-primary-active`** — the darker primary steps (live
  `var(--base-primary-color-hover/-active)`), for text, borders and fills.
- **Fixed: scrollbar thumb `:active`** faded to the low-alpha tint (it read `--pc-accent-hover`);
  it now reads `--pc-primary-active`.
- **BREAKING: `$base-inverse-bg` / `--base-inverse-bg` and `$base-text-inverted` /
  `--base-text-inverted` removed** (base-css-variables 2.0.0) — no runtime reader; the tooltip has its
  own `--base-tooltip-bg` / `--base-tooltip-text-color`.
- **Derived defaults = the contract formulas** (base-css-variables 2.0.0 derived contract). Only
  the inputs stay Sass colours (main/page bg, `text-color-1`, role colors + role text colors,
  on-fill text, overlay, shadow, palette). Every other color `$base-*` now defaults to the same
  CSS formula as `base-variables.css` — `text-color-2…4` mixed from `text-color-1` into main-bg;
  `subtle` / `elevated` / `disabled` / `border-color` as OKLCH lightness shifts; `hover` /
  `active` as overlays; role `-hover` / `-active` as black/white mixes (lighter in dark mode);
  input / dropdown / checkbox / tooltip tokens as `var()` of their sources. A theme that sets only
  the inputs gets the rest calculated from them, per mode scope; a theme that sets a derived
  `$base-*` keeps its value. Previously these were baked Corporate/Bootstrap literals, so a theme
  that didn't set one inherited a light-mode value — e.g. every dark theme's
  `--base-input-border-color` was `#e2e8f0`, and `--base-input-icon-bg-hover` /
  `--base-checkbox-border-color` / `--base-input-bg-disabled` were the compile-time Sass value
  instead of the theme's runtime one.
- **BREAKING (Sass):** derived `$base-*` defaults are CSS strings, not Sass colours — don't pass
  them to `color.adjust()` / `rgba()`. `$base-active-bg` (was `color.adjust($base-subtle-bg)`),
  `$base-input-bg-disabled` (was `rgba($base-input-bg, .5)`, now `var(--base-disabled-bg)`) and
  `$sidebar-submenu-hover-bg` / `-active-bg` (now OKLCH relative colors of `--base-subtle-bg`)
  were the only in-tree uses.
- `$base-overlay-bg` defaults to `rgba(30, 41, 59, .5)` (the contract value, was black 50%).
- **`--pc-*` all follow `--base-*` at runtime.** `--pc-main-bg`, `--pc-subtle-bg`, `--pc-success` /
  `-warning` / `-danger` / `-info` and their `-text-color` tokens were emitted as build-time
  literals, so a runtime `--base-*` override (or a mode block that only re-sets `--base-*`) reached
  the web components but not pure-admin. They are now `var(--base-*, <build value>)` like the rest.
  Compiled values are unchanged in all 16 themes (light + dark).
- **One shadow tone.** Every shadow now takes its colour from `--base-shadow-color` (15% black
  light / 40% dark by default) — the `$shadow-sm…2xl` / `$shadow-sidebar[-open]` presets, the
  `.shadow-sm` / `.shadow` / `.shadow-lg` utilities and the collapsed-sidebar flyouts. Sizes are
  unchanged; only the colour/opacity is shared, so a theme sets the tone once per mode and pure-css,
  pure-admin and the web components match (dark-mode shadows were near-invisible at 10–15%).
- **Fixed:** the collapsed sidebar's border read the compile-time `$border-color`; it now reads
  `--pc-border-color`.
- e2e: expectations updated to the Corporate defaults (`#0ea5e9`, 6px radius, palette slots,
  derived border) — the 5 specs that still expected Bootstrap values pass again.
- **`.bg-primary` / `.surface-primary`** now read `--pc-primary` (the role-utility loop no
  longer needs the `primary: accent` mapping).

### Fixed

- **Fit no longer misjudges a growing section with an absolutely positioned child.** For a
  `flex-grow` section Fit sums its children, but an absolute/fixed child (e.g. a slider's inset
  rail) stretches WITH the section, so the row read as ever-wider and over-degraded. Out-of-flow
  children are now skipped, and a growing section is never counted narrower than its own
  `min-width`.

### Removed

- **BREAKING: `$base-<role>-bg` / `--base-<role>-bg`** for success, danger, warning, info
  (in sync with base-css-variables 2.0.0). They were copies of `$base-<role>-color`; nothing
  in pure-css, pure-admin-core or the themes read them. Use `-color` for the fill.
- **BREAKING: `$base-<role>-text-light` / `$<role>-text-light` / `--base-<role>-text-light`**
  (base-css-variables 2.0.0). Their only reader was pure-admin-core's `$badge-<role>-bg`, which
  nothing used.
- **BREAKING: `$base-<role>-border` / `$<role>-border` / `--base-<role>-border`** — nothing read
  them (alerts use their own border token).
- **Dead `--base-*` tokens: `--base-hover-overlay`, `--base-active-overlay`,
  `--base-focus-ring-color`, `--base-focus-ring-width`** (and their `$base-*`).
  Left over from the pure-admin-core extraction: never part of the canonical
  `@keenmate/base-css-variables` contract, and no component read them (only the
  `scripts/query-editor-cm.html` prototype, with fallbacks). pure-admin's input/checkbox focus halos use
  `$focus-ring-width` / `$checkbox-focus-shadow`, which are unchanged. Themes that
  set `$base-focus-ring-color` keep compiling; it's now just a theme-local Sass
  variable. `scripts/check-base-parity.mjs` drops its allow-list, so pure-css and
  the canonical contract must now match exactly.


## [1.3.0-rc01] — 2026-10-12 [PUBLISHED]

### Added

- **`sidebar-flyout.js` — viewport-aware positioning for collapsed submenu
  flyouts.** In icon-collapse mode the submenu flyouts were pure CSS
  (`position:absolute; top:0`) with no collision detection, so a flyout on an
  item low in a tall menu opened downward off the bottom edge and was clipped /
  unreachable. The new engine (no Floating-UI dependency — hand-positioned with
  `getBoundingClientRect`, like `fit.js`) shifts a flyout up so its bottom stays
  on-screen, caps + scrolls it when taller than the viewport, and flips it to the
  start side (RTL-aware) if it would overflow the end edge. Event-delegated on
  `document`, so it survives SPA / LiveView DOM swaps; self-inits, acts only in
  collapsed mode. Registered at `pureCss.components.sidebarFlyout`.

### Changed

- **Sidebar submenus no longer shrink the font per nesting level.** Levels 2 and
  3 (and the collapsed-rail hover flyouts, incl. the nested level-3 flyout) were
  stepping the text down `base → md → sm → xs` (16 → 15 → 14 → 12px), which made
  collapsed-mode multilevel flyouts hard to read. Depth is already conveyed by
  indentation, so every submenu level now uses `$font-size-base` — a popup menu
  stays at full reading size regardless of depth. (`_sidebar.scss`,
  `_sidebar-states.scss`.)
- **Collapsed-rail flyouts now read as elevated floating cards, not more sidebar.**
  They were painted with the *sunken* `--base-subtle-bg` tone (on dark themes that
  was actually DARKER than the rail) + a weak shadow + an attached 3-sided border,
  so they looked muted. They now float: `--pc-sidebar-flyout-bg` (default
  `--base-main-bg`) with an 8% white **elevation film** so the panel is reliably
  lighter than the rail even when the theme's surface tones are close; the paired
  `--pc-sidebar-flyout-text` (default `--base-text-color-1`, so text stays readable
  on the lifted surface in every theme — the rail's own text colour would not); a
  full rounded border (detached card, was square-cornered + no inline-start border);
  and a pronounced `0 12px 32px rgba(0,0,0,.5)` shadow that reads on dark themes
  too. (`_sidebar-states.scss`.)

### Fixed

- **Collapsed-rail submenu flyouts no longer vanish the instant the cursor
  leaves the item.** The icon-rail hover flyouts toggled with `display:none ↔
  block`, which can't be transitioned — so leaving the trigger's hitbox hid the
  menu immediately, with no chance to travel back to it. They now hide via
  `visibility`/`opacity` with a ~0.4s hide delay (shown with zero delay), giving
  hover-intent grace; hovering the flyout itself still keeps it open.
  (`_sidebar-states.scss`.)

## [1.2.0] — 2026-10-07 [PUBLISHED]

### Added

- **Palette + neutral-text utilities graduated from `@keenmate/pure-admin-core`.**
  The flat colour-apply helpers that consume pure-css's palette (`--pc-color-N` /
  `--pc-color-N-text`) and text (`--pc-text-color-N`) tokens now live here beside
  `.text-color-N` and the role colours, completing the foundation utility surface:
  - **Palette property-forms (slots 1–9):** `.bg-color-N` (background),
    `.border-color-N` (border), `.text-on-color-N` (contrast text only), and the
    composite `.surface-color-N` (slot background + guaranteed-readable text). They
    join the existing `.text-color-N`; all emit `!important` for cascade parity with
    the role colours.
  - **Neutral text hierarchy:** `.text-body` (explicit default body colour) and
    `.text-secondary` (muted / subdued) → `--pc-text-color-1/2`, plus the compound
    `.text-caption` and `.text-lead` shorthands.

  These were temporarily homed in `pure-admin-core` so they were demo-able over the
  `file:` link without a pure-css release; this is their permanent home. The
  numbered `-color-N` helpers were also unprefixed from `pa-*-color-N` in that
  cycle (see pure-admin Initiative 2). pure-admin-core drops its copies and
  single-sources them from here — bump its `@keenmate/pure-css` dep to `^1.2.0`.

- **`--base-checkbox-scale` web-component bridge token** (`$base-checkbox-scale`,
  default `1`). Multiplies a checkbox's own box width/height — NOT a CSS
  `transform`, which pixel-snaps the fractionally-positioned mask glyph off-centre.
  The box sizes as `calc(<base-size> * var(--base-checkbox-scale))` and the glyph
  via `--base-icon-check-size`, so one knob resizes every checkbox in lockstep.

- **Role surface utilities — `.bg-{role}` / `.text-on-{role}` / `.surface-{role}`**
  (`utilities.scss`). The role parallel of the numeric
  `.{bg,text-on,surface}-color-N` family: fill from `--pc-{role}` (primary →
  `--pc-accent`), on-fill contrast text from `--base-text-on-{role}` (the only
  on-role contrast token — the foreground `.text-{role}` is a different colour).
  `.bg-{role}` sets the role colour as background only, `.text-on-{role}` the
  contrast text to pair with it, and `.surface-{role}` combines both in one class.
  Emitted for primary / success / warning / danger / info, all `!important` for
  cascade parity with the role text utilities.

- **Opt-in desktop overlay sidebar — `.sidebar-overlay`** (`_layout-responsive.scss`).
  The mobile off-canvas drawer (fixed sheet that slides in/out with a fading
  backdrop scrim) was refactored into a shared `sidebar-drawer-overlay` mixin
  parameterised by a body qualifier and drawer width. The mobile
  `@media (max-width: $mobile-breakpoint)` path calls it unqualified at a 90vw
  sheet; the new `body.sidebar-overlay` caller applies the same drawer behaviour at
  any width (normal `$sidebar-width`, 288px) so a burger can open a temporary
  floating sidebar on desktop with the content usable behind it. The qualifier
  composes onto `body` so the `body.loaded` transition gate and `.sidebar-visible`
  open state stay same-element compounds, and RTL still slides the drawer off the
  inline-start edge.

- **Foundation component catalog — `COMPONENTS.md` + `components.json`**
  (`scripts/build-catalog.mjs`, `npm run catalog`). A generated manifest of the
  foundation surface pure-admin's catalog deliberately doesn't track: the `pc-*`
  components (grid, app-shell, fit engine, responsive / mode state hooks,
  icon-hover) plus the unprefixed utility classes. Extraction is from the COMPILED
  bundles on purpose — the grid / visibility / offset families and the utilities
  are loop-generated, so only the compiled CSS is the complete list; a source-only
  parse would miss every interpolated class. Each `pc-*` class is assigned to a
  component by longest-prefix match against a hand-authored taxonomy, and the build
  FAILS on any unclassified class (drift) or unused prefix (stale) so coverage
  can't silently rot. Wired into `prepublishOnly` (build → catalog) and both files
  ship in the package `files[]`, giving the svelte / phoenix wrappers a source of
  truth to validate their non-`pa-*` emitted DOM against.

## [1.1.1] — 2026-09-26 [PUBLISHED]

### Fixed

- **Themes could not override `$base-*` — `_base-css-variables.scss` now `@import`s
  the variable vocabulary instead of `@use`ing it.** The file pulled its
  `$`-vocabulary in with `@use 'variables/index' as *`, but Sass refuses to expose
  a member whose name already exists in the importing global scope — so any consumer
  that set a `$base-*` value **before** importing (exactly what a theme does, relying
  on the `!default` flags) failed with *"This module and the new module both define a
  variable named $base-accent-color"*. The workflow documented at the top of that
  file therefore worked only for a theme that overrode nothing, and the first real
  downstream theme (`keen-docs-themes/cobalt2`) could not build. Switched to
  `@import 'variables/index'`, which shares the one global scope the `!default`
  mechanism needs (the same reason `variables/_index.scss` uses `@import`). pure-css's
  own `@use 'base-css-variables' as bcv` entry points are unaffected. Behaviour-
  preserving for the prebuilt CSS: all 7 artifacts rebuilt, every emitted `--base-*`
  token name and value identical. Committed as `40b5b88`; it reached `prod` just after
  the 1.1.0 tarball was cut, so 1.1.1 is its first published release.

## [1.1.0] — 2026-09-26 [PUBLISHED]

### Changed

- **Sidebar link / submenu-toggle hover is now instant (removed `transition: all`).**
  `.pc-sidebar__link`, the submenu toggle, and the sidebar search trigger animated
  their hover with `transition: all $transition-fast`, which swept in `color` /
  `background-color` — so the hover tint *faded in* and felt sluggish. Their hover
  only changes colours (no motion), so the transition was pure colour animation,
  against the "colours snap; transitions are motion-only" rule. Removed it; hover
  colours now snap. The genuine motion transitions are kept — the submenu chevron
  rotation (`transform`) and the icon-collapse label fade (`opacity` / `width`).

### Added

- **Icon hover affordance (foundation) — `_icon-hover.scss`.** Inside an enabled
  interactive control on `:hover`, icons react with no JS and no SVG computation,
  driven by convention + marker classes a wrapper stamps:
  - masked `.pa-icon` glyphs that declared `--pa-icon-src-hover` swap to the
    filled source (automatic; no-op for outline-only sets like Lucide);
  - Font Awesome `<i>` marked `.pc-icon-hover-fill` flips regular → solid via the
    `font-weight` axis (needs the `far` face, i.e. FA Pro);
  - outline icons marked `.pc-icon-hover-highlight` recolour to
    `--pc-icon-hover-color` (default: `--pc-accent`) — the hover cue for sets with
    no solid form.

  Applied to the shell contexts the foundation owns (`.pc-sidebar__link:hover` and
  the submenu `.pc-sidebar__toggle:hover`, so submenu parents match plain/child
  items) and a generic opt-in wrapper `.pc-icon-hover` for any enabled control. The behaviour
  is exposed as the `pc-icon-hover-effects` mixin so component layers (pure-admin
  core on `.pa-btn` / `.pa-tabs__item`, etc.) can apply the same effects to their
  own selectors without redefining them. Additive; no change to existing output.
  (Two-asset outline↔solid toggle for Heroicons / Fluent is a follow-up, wired
  when a wrapper renders both layers.) See `pure-admin/docs/icon-hover-fill-design.md`.

## [1.0.6] — 2026-09-20 [PUBLISHED]

### Added

- **`--base-icon-check-size` — a runtime mask-size knob for the selection glyph,
  so the glyph and its scale re-theme in lockstep.** The check mark
  (`--base-icon-check`) and the indeterminate dash (`--base-icon-indeterminate`)
  share one mask box, but the size that box was painted at was hard-coded
  downstream per consumer. This adds a single `$base-icon-check-size` (`68%`
  default, emitted as `--base-icon-check-size`) that both pure-admin and the
  Keenmate web components read, so overriding the check glyph **and** its scale
  re-sizes the mark everywhere at once — e.g. swap in an edge-to-edge glyph like a
  star and shrink it from this one knob. `68%` leaves breathing room inside the
  box; it also sizes the indeterminate mark since that shares the mask box.
  Authored in `variables/_base.scss` and emitted from `output-base-css-variables`,
  so both `base.css` and the `pure-css.css` bundle carry it. Mirrors the canonical
  `@keenmate/base-css-variables` contract (parity guard green).

## [1.0.5] — 2026-09-18 [PUBLISHED]

### Fixed

- **Ordered lists (`<ol>`) regressed to `disc` bullets instead of numbers.** In
  1.0.4 the `--pc-list-bullet-type` knob was applied to the shared `ul, ol`
  reboot rule with a `disc` default, so every `<ol>` (bare, or `.pa-list-ordered`
  and any consumer's ordered list) rendered filled bullets instead of `decimal`
  numbers. The marker knob is an **unordered** concern, so it now lives on a
  `ul`-only rule; `<ol>` keeps the browser-default `decimal` (ordered-marker
  variants like roman/alpha stay a per-component override). The shared
  margin/padding rule on `ul, ol` is unchanged.

## [1.0.4] — 2026-09-18 [PUBLISHED]

### Added

- **`--pc-list-bullet-type` — runtime list-marker knob on the `ul, ol` reboot,
  backed by the `--base-list-bullet-type` contract.** Switch a list's marker
  (`disc` / `circle` / `square` / `none` / `decimal` / …) without a recompile: set
  `--pc-list-bullet-type` at `:root`, on an ancestor, or per-instance
  (`style="--pc-list-bullet-type: square"`). Applies to every list since it sits on
  the base `ul, ol` reboot. It resolves as
  `var(--pc-list-bullet-type, var(--base-list-bullet-type, disc))` — the per-instance
  `--pc-` knob wins when set, else the themeable `--base-list-bullet-type` default
  (newly added to `@keenmate/base-css-variables`, mirrored as `$base-list-bullet-type`
  and emitted from `output-base-css-variables` in both `base.css` and the bundle),
  else the inline browser-default `disc`. The `--pc-` knob itself is **not** emitted by
  `output-*` mixins — set it only where a per-instance marker is wanted. Lists that
  reset the marker (`list-style: none` on nav/sidebar menus, `.unstyled`, downstream
  `--unstyled` / `--bordered` / … modifiers) still win on source order.
- **Three action / navigation icon tokens: `--base-icon-download`,
  `--base-icon-link`, `--base-icon-external-link`.** Mask-friendly Lucide glyphs
  (`download` = tray + down arrow for save-to-disk / export; `link` = chain for
  hyperlink / attach-URL; `external-link` = diagonal arrow-out-of-box for links
  that open in a new tab / leave the app), added to `variables/_base.scss` and
  emitted from `output-base-css-variables` (both `base.css` and the `pure-css.css`
  bundle carry them). Consumed by pure-admin's `--pa-icon-download` /
  `--pa-icon-link` / `--pa-icon-external-link` (which fell back to inline glyphs
  until these landed). Mirrors the canonical `@keenmate/base-css-variables`
  contract (parity guard green).

## [1.0.3] — 2026-09-16 [PUBLISHED]

### Added

- **Three affordance icon tokens: `--base-icon-settings`, `--base-icon-bell`,
  `--base-icon-user`.** Mask-friendly Lucide glyphs (`settings` = cog / gear;
  `bell` = notification bell; `user` = person / profile), added to
  `variables/_base.scss` and emitted from `output-base-css-variables` (both
  `base.css` and the `pure-css.css` bundle carry them). For preferences/config,
  notification, and profile affordances; consumed by pure-admin's
  `--pa-icon-settings` / `--pa-icon-bell` / `--pa-icon-user`. Mirrors the
  canonical `@keenmate/base-css-variables` contract (parity guard green).
- **Four status / severity icon tokens: `--base-icon-info`,
  `--base-icon-success`, `--base-icon-warning`, `--base-icon-danger`.**
  Mask-friendly Lucide glyphs (info = circle-i, success = circle-check,
  warning = triangle-alert, danger = circle-x), added to `variables/_base.scss`
  and emitted from `output-base-css-variables` (both `base.css` and the
  `pure-css.css` bundle carry them). One shared family so every severity surface
  shows the same mark; consumed by pure-admin's `--pa-icon-info` / `-success` /
  `-warning` / `-danger`. Mirrors the canonical `@keenmate/base-css-variables`
  contract (parity guard green).

### Changed

- **The sidebar search icon (`.pc-sidebar__search-icon`) is now a masked
  `--base-icon-search` glyph instead of a `🔍` text emoji.** Painted in
  `currentColor` via `mask` (same technique as `.pc-sidebar__chevron`), so it
  renders identically across platforms/fonts and re-skins from the shared
  `--base-icon-search` knob — matching pure-admin's `.pa-icon--search` and the
  navbar search. `font-size: 0` collapses any legacy `🔍` still in markup so it
  never double-renders; consumers can drop the emoji from the button
  (`<button class="pc-sidebar__search-icon">`). The literal Lucide glyph remains
  the standalone fallback when `base.css` is absent.

## [1.0.2] — 2026-09-15 [PUBLISHED]

### Added

- **A `--base-icon-refresh` token.** Lucide's two-curved-arrows (`refresh-cw`)
  glyph — reload / re-fetch a view or dataset — added to `variables/_base.scss`
  and emitted from `output-base-css-variables` (so both the standalone `base.css`
  and the `pure-css.css` bundle carry it). Sits in the utility-icon row next to
  `search` and `filter`; consumers spin it with a CSS animation while a refresh
  is in flight.
- **Three `--base-icon-*` tokens: `copy`, `ellipsis`, `save`.** Mask-friendly
  Lucide glyphs, added to `variables/_base.scss` **and** emitted from
  `output-base-css-variables` (so both the standalone `base.css` and the
  `pure-css.css` bundle carry them).
  - `copy` (two overlapping sheets) — copy-to-clipboard.
  - `ellipsis` (three dots) — the "more / overflow" affordance. The vertical
    variant is the **same glyph rotated 90°** (rotate-one-glyph, like `chevron`),
    so consumers don't need a separate token.
  - `save` (floppy disk) — persist / commit.

  These complete the affordance set pure-admin migrated off Font Awesome: its
  `--pa-icon-copy` / `-ellipsis` / `-save` already routed through these
  `--base-icon-*` names with inline fallbacks, so they now become fully
  theme-overridable with no pure-admin change.

## [1.0.1] — 2026-09-13 [PUBLISHED]

### Fixed

- **Sidebar type-and-go search text was invisible on themes with a
  mode-independent sidebar (e.g. express light).** The framed search box
  (`.pc-sidebar__search`) sits on the **input** surface (`--base-input-bg`), but
  its field text and its `:hover` colour used `--pc-sidebar-text` — a token tuned
  for the **sidebar** surface. When a theme keeps the sidebar one colour across
  modes (express: always-black sidebar → `--pc-sidebar-text: #fff`), that white
  text landed on the light input background and vanished (white-on-white). Both
  now use `--base-input-color`, which is emitted per-mode alongside
  `--base-input-bg`, so the text/background pair is always legible. Affects
  `.pc-sidebar__search-field` and `.pc-sidebar__search:hover`.

## [1.0.0] — 2026-09-12 [PUBLISHED]

The **first stable release** — the 1.0.0-rc series culminates here. Two additive
changes since rc09: the shared `--base-*` icon contract gains a `filter` glyph and
a `check` / `indeterminate` selection pair, and the mode/variant class-placement
rule is now documented.

### Added

- **Three `--base-icon-*` tokens: `filter`, `check`, `indeterminate`.** All
  mask-friendly Lucide glyphs, authored in the canonical
  `@keenmate/base-css-variables` contract first and mirrored into
  `variables/_base.scss` + `output-base-css-variables` (parity drift-guard stays green).
  - `filter` (funnel) — "refine / narrow a list", deliberately distinct from
    `search` (find-by-text).
  - `check` (✓) + `indeterminate` (−) — the checkbox / tree-node selection pair
    shared by web-multiselect, web-treeview and plain checkboxes: `check` =
    selected, `indeterminate` = a tri-state parent whose children are a mix.
    `indeterminate` shares the minus shape with `collapse` but is its own
    independently-overridable knob (selection ≠ disclosure, mirroring add vs expand).
- **"Mode & variant class placement" documentation.** A new README section, plus a
  matching `NOTE` in `_base-css-variables.scss`, explaining that `.pc-mode-*` /
  `.pa-color-*` classes must sit on `<html>` (`:root`), not `<body>`: derived
  component tokens emitted once at `:root` (e.g. `--pa-btn-info-bg: var(--pc-info)`)
  freeze at the default-mode value if the mode class lands on a descendant, so role
  buttons/surfaces fail to recolour on switch. Includes the one-frame
  `transition: none` trick to avoid a colour flash.

## [1.0.0-rc09] — 2026-09-10 [PUBLISHED]

The **shell/namespace decoupling** release. Part of the ecosystem-wide
`--pc-*` → `--pa-*` component-token rename (custom-property prefix now matches
class prefix: `--pc-*`/`.pc-*` = pure-css foundation + shell, `--pa-*`/`.pa-*` =
pure-admin components). pure-css owns none of the renamed tokens; this release
only removes the shell's few incidental references to pure-admin component
tokens so the foundation never points into pure-admin's namespace.

### Changed

- **The app shell no longer references pure-admin component tokens.** Three shell
  surfaces read a `--pc-*` *component* token as the first tier of a fallback
  chain — the fit-flyout, navbar dropdown and resize-handle used
  `var(--pc-card-bg, var(--base-main-bg))`; the sidebar search used
  `var(--pc-input-bg, var(--base-input-bg))`; and the sidebar/navbar chevrons
  used `var(--pc-icon-chevron, var(--base-icon-chevron, …))`. Those component
  tokens are being renamed to `--pa-*` (pure-admin's namespace), which the
  foundation must not depend on, so each reference now reads its `--base-*`
  foundation value directly. **Rendered output is unchanged** — every dropped
  tier resolved to the same `--base-*` fallback already.

## [1.0.0-rc08] — 2026-09-10 [PUBLISHED]

The **foundation-only + coherent-contract** release. rc08 finishes what rc07
started: pure-css sheds pure-admin's component vocabulary to become a true
foundation, the `--base-*` contract is cleaned up into a coherent, fully-named
token API, a shared themeable icon layer lands, and the default palette is
rebased onto pure-admin **Corporate**. The canonical `--base-*` list now lives in
the parent package [`@keenmate/base-css-variables`](https://www.npmjs.com/package/@keenmate/base-css-variables);
pure-css mirrors it and a drift guard keeps the two honest.

### ⚠ Breaking

- **The `--pc-*` component layer moved to `@keenmate/pure-admin-core`.** pure-css
  no longer ships `variables/_components.scss` or emits the component token
  mixins (`output-pc-component-variables`, `output-pc-component-mode-variables`,
  `output-pc-alert-variables-{light,dark}`) — the whole buttons / cards / tables /
  modals / tabs / alerts / badges / panels / command-palette / multiselect /
  sentiment / form-spacing vocabulary. pure-css is now **foundation-only**: the
  `--base-*` bridge plus the base `--pc-*` tokens (surfaces, text, accent, links,
  border, the semantic role identities, the theme palette slots, the radius
  scale). Anything that relied on pure-css emitting component `--pc-*` tokens must
  now take them from **pure-admin-core ≥ 2.9.0-rc20**, which owns the mixins and
  the `$`-vocabulary. Consumers of the compiled `dist/css/*` are unaffected; only
  SCSS consumers that `@include`d the component mixins need the core bump.

### Added

- **A shared, themeable icon contract — 13 `--base-icon-*` tokens.** `chevron`,
  `caret-down`, `caret-up`, `close`, `clear`, `remove`, `expand`, `collapse`,
  `add`, `edit`, `delete`, `search` (Lucide defaults), emitted as percent-encoded
  SVG data-URIs meant to be painted via `mask` + `background: currentColor`. One
  `--base-icon-*` override re-skins the shell, pure-admin components, and the web
  components together. The dismiss family (`close`/`clear`/`remove`) cascades off
  `--base-icon-close`; the CRUD family (`add`/`edit`/`delete`) reads as distinct
  verbs (delete is a trash bin, not an ✕). Two disclosure models are documented:
  chevron **rotates one glyph**, expand/collapse **swaps two**.
- **A coherent `--base-*` token API (WS7).** `--base-border-width`; the
  `--base-primary-*` role set as aliases of accent; `--base-secondary-color(-hover)`
  + `--base-text-on-secondary`; `--base-text-on-{primary,danger,success,warning,info}`
  (the `text-on-<role>` convention); `--base-info-bg` (role symmetry); the brand
  palette `--base-color-1..9` (+ `-text`), aliased by `--pc-color-N`; and the
  non-colour scales `--base-space-*`, `--base-shadow-{sm,md,lg}`,
  `--base-duration-*` + `--base-ease-*`, and `--base-z-*`.
- **`--pc-hover-bg` / `--pc-active-bg`** base tokens, so component hover/active
  states read a dedicated interaction-state axis instead of borrowing the
  recessed `--base-subtle-bg` surface.
- **`component-reset` — a Shadow-DOM reset entry** (`./component-reset`,
  `dist/css/component-reset.css`). The counterpart to `reboot` for web components:
  a `:host` box-sizing + inherited-typography reset pinned to `--base-*` so a host
  page can't bleed into a component's shadow root. Sets no `rem` base; pair with
  `base`. This brings the build to **7 artifacts**.

### Changed

- **Default theme rebased onto pure-admin Corporate.** `$base-*` defaults now
  track Corporate — accent `#0ea5e9`, slate text/surfaces, role hues emerald /
  red / amber / cyan — and the palette is sourced from `$base-color-1..9`. This
  changes pure-css's **un-themed default look**; themed apps are unaffected since
  every theme sets its own `--base-*`. (Verified: of the reconciled defaults, only
  `--base-input-border-color` — the one un-owned token — shifts themed output.)
- **`--base-disabled-bg`** given its own distinct value (`#f1f3f5`) instead of
  colliding with the hover/subtle surface.
- **The shell chevrons are now SVG masks, not a `›` text glyph.** The sidebar
  collapse chevron and the navbar "more" chevron render `--base-icon-chevron` via
  a mask box (rotated on open); the `fit.js` injectors emit empty spans painted by
  CSS.

### Removed

- Dead `--pc-multiselect-*` and the simple `--pc-badge-*` tokens (web-multiselect
  themes off its own `--ms-*` namespace; badges read `--pc-btn-*` / `--pc-color-*`).

### Internal

- **`@keenmate/base-css-variables` is the canonical `--base-*` parent.** pure-css
  mirrors its token list into `$base-*` SCSS; `scripts/check-base-parity.mjs`
  fails the build if the emitted `--base-*` names drift from the contract (4 dead
  tokens allow-listed). Going-forward rule: author a new `--base-*` token in
  base-css-variables first, then mirror it here.

## [1.0.0-rc07] — 2026-09-08 [PUBLISHED]

The **shared theming knob** release. Before rc07 the same visual token (a tooltip
background, an input border, a dropdown surface) was produced *twice and
independently* — pure-admin's `--pc-*` component tokens were baked compile-time
literals, while the Keenmate web components read `--base-*` live — so they agreed
only by coincidence and diverged the instant a theme retuned `--base-*` at
runtime (every dual-mode theme does exactly this at `.pc-mode-dark`). rc07 makes
`--base-*` the single runtime knob: override one namespace and pure-admin
components + the web components re-theme together, in light and dark.

### Added

- **Gap `--base-*` tokens the web components already read but pure-css never
  emitted** — so they stop falling through to hardcoded component defaults and
  actually theme: `--base-text-inverted`, `--base-checkbox-border-color`,
  `--base-input-border-color` (+ the `--base-input-border` shorthand),
  `--base-input-clear-color` / `--base-input-clear-bg-hover`, the solid role
  fills `--base-success-bg` / `--base-danger-bg` / `--base-warning-bg`, and
  `--base-rem`.

### Changed

- **`--pc-*` component tokens now derive from `--base-*` at runtime.** ~40 themed
  `--pc-*` tokens (buttons, cards, inputs, checkbox, input groups, tables, modal,
  tooltip/popover, command palette, multiselect) were rewritten from baked
  `#{$…}` literals to the guiding-rule form `var(--base-x, #{$fallback})`. The
  `#{$fallback}` preserves today's compiled value, so **light-mode output is
  unchanged** — but the token now follows any runtime `--base-*` override, shared
  with the web components.
- **The app shell surfaces stay compile-time — deliberately not `--base-*`-derived.**
  The navbar/sidebar/footer surface + text tokens (`--pc-navbar-*`,
  `--pc-sidebar-*`, `--pc-footer-*`) are emitted as plain `#{$…}` literals, *not*
  `var(--base-main-bg, …)`. The shell is a distinct brand surface a theme sets on
  its own (e.g. a yellow navbar) independent of the `--base-*` card/page palette;
  since `--base-main-bg` is always emitted, deriving the navbar from it would let
  the base palette win and erase the brand colour. Standalone (`base.css`-only)
  rendering is still covered — the shell CSS itself resolves
  `var(--pc-navbar-bg, var(--base-main-bg))`, so the `--base-*` floor applies only
  when no `--pc-*` is emitted (the rc06 contract), not as a runtime override of it.
- **Surface-token naming realigned with the `--base-*` model (B5).**
  `--pc-main-bg` is now the **white surface** (`--base-main-bg`), `--pc-subtle-bg`
  the **muted grey** (`--base-subtle-bg`), and `--pc-page-bg` remains the **grey
  canvas**. Previously `--pc-main-bg` *was* the grey canvas and `--pc-subtle-bg`
  *was* white — an inversion vs the `--base-*` vocabulary. pure-css's own shell
  canvas usages (reboot `body`, `.pc-layout`, scrollbars) were repointed
  `--pc-main-bg` → `--pc-page-bg` so the canvas stays grey. **Downstream code
  reading `--pc-main-bg` / `--pc-subtle-bg` must re-check intent** — see
  pure-admin-core rc19, which repoints its component surfaces accordingly.
- `$base-elevated-bg` default changed from the stray `#f5f5f5` to `$base-page-bg`.

### Fixed

- **Broken `$`-link:** `$input-border` was a hardcoded `#ced4da` (the comment even
  claimed it came from base) — reconnected to `$base-input-border-color`, so input
  borders finally track the theme.
- **Semantic surface reconciliation** so pure-admin and the web components resolve
  the *same* base token per surface: card/table headers + striped rows →
  `--base-elevated-bg`, dropdown/popover → `--base-dropdown-bg`, table/multiselect
  hover → `--base-hover-bg`, checkbox border → `--base-checkbox-border-color`.
- **Sidebar search box alignment + collapsed-rail gating (`_sidebar.scss`).** The
  search input's inline padding was rebalanced to `0 $spacing-base 0 $spacing-sm`
  so its magnifier lines up with the nav-row icons below it (margin `$spacing-sm` +
  padding-left `$spacing-sm` = the `$spacing-base` nav inset) instead of sitting one
  box-margin too far in. The collapsed-rail rules that shed the search frame/field
  down to the submit icon were re-scoped from `.pc-layout__sidebar--icon-collapse`
  to `.sidebar-hidden .pc-layout__sidebar--icon-collapse` — the mode class stays on
  the element while the rail is expanded, so the unscoped rules were stripping the
  search frame in the expanded state too.

## [1.0.0-rc06] — 2026-08-30

### Fixed

- **The app shell now renders standalone — component `--pc-*` tokens fall back to
  `--base-*`.** rc05 relocated the shell into the foundation, but its CSS
  hard-referenced component tokens (`--pc-navbar-bg`, `--pc-sidebar-*`,
  `--pc-footer-*`, `--pc-card-bg`, `--pc-input-bg`) that pure-css does **not**
  emit — those are pure-admin's `output-pc-component-variables` contract. So a
  consumer linking `base.css` / `pure-css.css` alone (keen-docs hit this) got an
  unstyled navbar/sidebar. Every such reference now carries a `--base-*` fallback
  traced from the token's own derivation: `var(--pc-navbar-bg, var(--base-main-bg))`,
  `var(--pc-sidebar-bg, var(--base-page-bg))`, navbar/sidebar text →
  `--base-text-color-1/2`, borders → `--base-border-color`, submenu surfaces →
  `--base-subtle-bg`, input → `--base-input-bg`. This makes `--pc-*` an *optional*
  override layer over a guaranteed `--base-*` floor — link only the base vars and
  the shell just works; set `--pc-navbar-bg` to tune the bar independently of the
  page. 40 references across the eight shell partials.
- **Dangling token references in `_fit-flyout.scss`.** The fit-flyout trigger
  referenced `--pc-accent-color` (defined nowhere — the token is `--pc-accent`)
  with no fallback, so its focus outline was inert; and `--pc-hover-bg` (also
  undefined) with only an rgba literal. Repointed to
  `var(--pc-accent, var(--base-accent-color))` and
  `var(--pc-hover-bg, var(--base-hover-bg, rgba(…)))`.

### Changed

- **Unified the `--pc-border-radius*` scale with the `--base-border-radius-*`
  contract the components already use.** pure-css shipped two disconnected radius
  systems: `--base-border-radius-sm/md/lg` (the unitless rem-multipliers
  `0.4/0.6/0.8` every web/svelte component reads — e.g. web-multiselect's
  `calc(var(--base-border-radius-md) * --ms-rem)`), and its OWN
  `--pc-border-radius-sm/base/lg` as hardcoded `2px/4px/8px` literals disconnected
  from the base layer. On one themed page a `<keen-web-multiselect>` and a pure-css
  `.rounded` element rounded differently, and a runtime `--base-border-radius-*`
  override re-rounded the components but not pure-css's own elements. The three
  `--pc-border-radius*` tokens now derive from the base contract —
  `calc(var(--base-border-radius-{sm,md,lg}, <default>) * 1rem)` (unsuffixed
  `--pc-border-radius` = the `-md` mid step) — mirroring how `--pc-border-color`
  already tracked `--base-border-color`. **Rendered radii change** to match the
  ecosystem: `-sm` 2px → 4px, mid 4px → 6px, `-lg` 8px (unchanged). Overriding
  `--base-border-radius-*` now re-rounds pure-css and the components together.

## [1.0.0-rc05] — 2026-08-27 [PUBLISHED]

### Added

- **The app shell moves into the foundation — navbar, sidebar, and layout
  container.** pure-css was variables + grid + utilities; rc05 also relocates the
  structural app-shell layer out of pure-admin-core, so a standalone page (docs
  site, portal) gets the same navbar/sidebar/layout chrome as a full pure-admin
  app without pulling in the component library. Seven new partials, all `@use`d
  into the `pure-css.css` **bundle only** (base.css / grid.css / utilities.css
  untouched; no new standalone artifact):
  - `_navbar.scss` + `_navbar-elements.scss` — the fixed navbar (`.pc-navbar`
    with `__inner`/`__start`/`__center`/`__end` regions) and its elements (burger
    menu, brand wordmark `.pc-app-header`, nav menu `.pc-navmenu`, page title
    `.pc-page-header`, profile button, theme switcher).
  - `_sidebar.scss` + `_sidebar-states.scss` — the sidebar nav with nested
    submenus (`.pc-sidebar`, `.pc-layout__sidebar`, drag-to-resize
    `.pc-sidebar-resize`) and its hidden / icon-collapse / expanded states.
  - `_layout-container.scss` — the layout wrapper (`.pc-layout` with
    `__inner`/`__main`/`__content`/`__footer` and the `.pc-footer__*` regions),
    including sticky/scroll content modes. Emitting `.pc-layout__main` here also
    gives the grid's container-query responsive columns (`.pc-col-md-*`) their
    documented automatic containment context in the same bundle (the
    `_pa-grid.scss` note is corrected from the pre-rc04 `.pa-layout__main` to
    `.pc-layout__main`).
  - `_layout-responsive.scss` — the mobile/tablet media queries for the shell.
  - `_resize-handle.scss` — a mixin-only partial (emits nothing on its own)
    providing the shared grab-knob look `@use`d by the sidebar resize handle and
    splitter gutters.
  - `_fit-flyout.scss` — the Fit engine's floating-menu sink
    (`.pc-fit-flyout__*`): a `•••` trigger + a `<body>`-parented panel that
    `fit.js` fills on demand when slots relocate out of the row.

  pure-admin-core keeps same-named partials that now just `@forward` these, so the
  shell is single-sourced in the foundation and the two can't drift.

- **The shell's behaviour ships too — a dependency-free JS runtime (`src/js/`).**
  The shell is no longer styling-only: the foundation now carries the vanilla-JS
  runtime that drives it, so pure-css is no longer a CSS-only package. Shipped
  **as source** (no build step) via a new `./js` export (and `./js/*` for
  individual engines); `files` gains `src/js/`.
  - `pure-css.js` installs the `window.pureCss` namespace — a tiny event bus,
    live viewport / OS-colour-scheme / capability-first device sources, overlay
    primitives (scroll-lock, keyboard-inset), an open-menu registry, a shared
    `config` baseline (single-sourced from SCSS via `--pc-*` vars), and
    `components.initAll(scope)`. Load-order-safe and stands alone when pure-admin
    is absent; `pure-admin.js` adopts the same buses by reference on top.
  - `fit.js` — the Fit engine (`data-pc-fit` = hide / steps / relocate). It
    **absorbs the former `navbar-collapse.js`** (progressive nav folding via
    `data-pc-fit-nav`, sinking items to the sidebar or a generated "More" menu),
    so that separate file no longer exists.
  - `navbar-dropdown.js` (tap-toggle nav dropdowns/submenus),
    `sidebar-resize.js` (drag-to-resize the sidebar), and
    `container-breakpoint.js` (container-query breakpoint driver).

  Shell CSS is authored no-JS-safe, so styling degrades gracefully rather than
  breaking when the runtime isn't loaded.

### Fixed

- **Migrated the dead `data-pa-nav-collapse` hook to `data-pc-fit-nav`.** The
  relocated nav-collapse CSS keyed on the pre-rc04 `pa-`-branded
  `[data-pa-nav-collapse]` attribute driven by the old `navbar-collapse.js`;
  since that engine is now merged into `fit.js` (which reads `data-pc-fit-nav`),
  the selectors in `_navbar-elements.scss` / `_layout-responsive.scss` were stale
  and matched nothing. Repointed at `[data-pc-fit-nav]` and corrected the
  companion comments (`navbar-collapse.js` → `fit.js`). Also de-branded the fit
  hide-class `.pa-fit-hidden` → `.pc-fit-hidden`.

### Internal

- **GitHub Actions release workflow (`.github/workflows/release.yml`).** On a `v*.*.*`
  tag push, builds the CSS (`npm ci` + `npm run build`) and publishes a GitHub Release
  with a `pure-css-<version>.zip` (bundling `dist/`, `src/scss/`, `README.md`,
  `CHANGELOG.md`, `LICENSE` — the same set as the package `files`, so the zip is a
  toolchain-free drop-in for consumers who don't use npm) plus a `.sha256` checksum.
  Auto-generated release notes; tags containing `-` (rc) publish as a pre-release.
  Mirrors pure-admin-core's release workflow, adapted for this single-package repo.
- **Exhaustive, data-driven utilities e2e coverage.** Rewrote `e2e/utilities.spec.ts`
  from a handful of spot-checks into a hard value assertion for 655 of the 664 shipped
  utility classes (the 9 `auto` sizing classes — `m-auto` + per-side, `w-auto`, `h-auto` —
  are layout-resolved and covered behaviourally instead). Each family measures every one
  of its classes' computed styles in a single in-browser pass, then diffs in Node so a
  failure lists exactly which classes are off; the expectations independently encode the
  10px-rem contract and the documented scales rather than reading them back from the CSS,
  so a failure means the compiled output disagrees with the contract or the contract
  regressed. Renamed the fixture `test/utilities.html` → `test/utilities-scale.html` with
  definite-size `#w-parent` / `#h-parent` containers so percentage widths/heights resolve
  to known px. Test-only — no change to shipped CSS.

## [1.0.0-rc04] — 2026-08-26 [PUBLISHED]

### Changed (BREAKING)

- **pure-css now ships only the BASE token contract — component tokens moved to
  the consumer that owns the components.** pure-css is a *foundation*: its
  bundles (`pure-css.css`, `base.css`) now emit only the ~46 base `--pc-*` tokens
  its own CSS consumes or exposes as universal theming primitives (surfaces,
  text, accent, links, border, the semantic role identities + their utility text
  colours, the theme palette slots, the radius scale). The ~165 **component**
  tokens (`--pc-btn-*`, `--pc-card-*`, `--pc-table-*`, `--pc-alert-*`, badges,
  tooltips, panels, command palette, multiselect, sentiment scale, form spacing,
  the derived contextual surfaces, admin layout chrome) are no longer emitted by
  the foundation. They are pure-admin's contract.
  - `output-pc-css-variables` is now base-only. The component tokens are emitted
    by the new **`output-pc-component-variables`** mixin (+ the existing
    `output-pc-alert-variables-{light,dark}`), which pure-css still *defines*
    (they read the shared `$`-variable vocabulary in `variables/*`, so they must
    be authored where that vocabulary is in scope) but does **not** call from its
    own bundle. Consumers that ship the components — pure-admin core, every
    theme — opt in by `@include output-pc-component-variables` alongside
    `output-pc-css-variables`.
  - **Theme authors / anyone calling the emit mixins must add
    `@include output-pc-component-variables;`** (after `output-pc-css-variables`)
    or lose every component token. Consumers of the *compiled* theme/core CSS are
    unaffected — the emitted token set is identical, just split across two mixins.
- **Every emitted CSS variable de-branded from `--pa-*` to `--pc-*`.** pure-css is
  a *foundation*, but it still emitted its entire runtime custom-property surface
  under pure-admin's `pa` brand. The full `--pa-*` set (~210 vars: `--pa-accent`,
  `--pa-text-color-*`, `--pa-card-bg`, `--pa-border-*`, the contextual /alert sets,
  `--pa-color-1..9` + `-text`, the new `--pc-*` form-spacing family already shipped
  this cut, etc.) is renamed to `--pc-*`. This completes the same de-branding the
  grid/mode classes started above — nothing pure-admin-branded remains in the
  foundation's output.
  - **The emit mixins move too:** `output-pa-css-variables` → `output-pc-css-variables`,
    `output-pa-alert-variables-light` / `-dark` → `output-pc-alert-variables-*`.
    (`output-base-css-variables` is unchanged — `--base-*` is a separate, neutral
    web-component contract and stays.)
  - **Untouched:** `--base-*` (web-component bridge), `--page-loader-*` (pre-FOUC
    loader), and the `.pa-color-{name}` colour-variant **class** (a class, not a
    `--pa-` variable).
  - **Migration:** a boundary-aware replace of the string `--pa-` → `--pc-` across
    markup, stylesheets, inline `style="--pa-…"`, JS `getPropertyValue`/`setProperty`
    calls, and every theme's `:root` / dark-mode `--pa-*` override block. Safe
    because the leading `--` + trailing `-` can't match `--base-*` or `--page-loader-*`.
    pure-admin, its demo, all 16 themes, and the svelte/keen wrappers migrate in
    lockstep with this release.
- **Grid classes renamed from the consumer-branded `pa-` to the foundation's own
  `pc-` prefix.** `.pa-row` → `.pc-row`, `.pa-col*` → `.pc-col*` (all percentage /
  fraction / responsive / `--grow`/`--shrink`/`--no-padding` variants),
  `.pa-offset*` → `.pc-offset*`, `.pa-cq` → `.pc-cq`, `.pa-hide*` → `.pc-hide*`,
  `.pa-show*` → `.pc-show*`. The grid is a pure-css *foundation* primitive, so it
  should not carry pure-admin's (`pa`) brand — this de-couples it. **No dual-emit:**
  the old `pa-*` grid classes are gone. Consumers must migrate markup
  (`class="pa-col-1-2"` → `class="pc-col-1-2"`) — a boundary-aware find/replace
  (careful: `pa-col` is a substring of `pa-color-*`, which must NOT be touched).
  pure-admin, its demo, and the svelte/keen wrappers are migrated in lockstep.
- **Light/dark mode scope classes renamed `.pa-mode-*` → `.pc-mode-*`.**
  The light/dark scopes the foundation emits its variables against (and that apps
  toggle on `<body>`) are foundation-owned, so they move to the `pc-` prefix too.
  `output-pc-css-variables` now emits at `:root, .pc-mode-light, .pc-mode-dark`.
  Consumers toggling the class in JS (`classList.add('pc-mode-dark')`) and themes'
  dark-mode blocks migrate in lockstep. (Safe replace: the string `pa-mode-` →
  `pc-mode-`; `pa-modal` is untouched since `mode` ≠ `moda`.)

### Added

- **Sizing utilities consolidated into the foundation.** The universal sizing/flex
  utilities that had been left in pure-admin now live here, so a standalone
  pure-css page has the full set: viewport heights `h-full` / `h-screen` /
  `min-h-full` / `min-h-screen` / `max-h-full` / `max-h-screen`, and the
  Tailwind-style flex shorthands `flex-1` / `flex-auto` / `flex-initial` /
  `flex-none` / `flex-grow` / `flex-shrink` (alongside the existing
  `flex-grow-0/1`, `flex-shrink-0/1`). pure-css already owned the width/height %
  + rem scales (`w-*`/`h-*`, `wr-*`/`hr-*`) and the full min/max families
  (`minw-*`/`maxh-*`/`minwr-*`/`maxhr-*`/…); pure-admin's duplicate rem-height
  `h-Nx`/`min-h-Nx`/`max-h-Nx` set (byte-identical to `hr-N`/`minhr-N`/`maxhr-N`)
  is retired in favour of the foundation's `hr-`/`wr-` naming (`r` = rem).
- **Complete form-spacing contract as runtime CSS variables, under a pure-css-owned
  `--pc-` namespace.** `output-pc-css-variables` now emits the full anatomy of a
  form's spacing at `:root`, so every consumer (pure-admin, keen-docs,
  keen-pure-admin) shares one contract instead of re-declaring `var()` chains or
  being stuck with compile-time-only margins:
  - Vertical rhythm: `--pc-label-gap` (label → control), `--pc-help-gap`
    (control → help/error), `--pc-field-gap` (field → field),
    `--pc-form-actions-offset` (last field → actions row).
  - Inline gaps: `--pc-form-gap` (shared + label↔inline-icon), `--pc-choice-gap`
    (between options), `--pc-choice-inner-gap` (control↔label), `--pc-form-actions-gap`
    (between buttons), `--pc-field-horizontal-gap` (horizontal label col↔input col).

  The inline "gap" family chains to `--pc-form-gap` (one knob moves them all);
  every var is also overridable on its own scope. These are the first
  foundation-owned runtime vars to use `--pc-` rather than the legacy
  consumer-branded `--pa-` prefix — new foundation tokens should follow suit.

### Changed

- **Renamed the misleading `$form-scale` token to `$form-gap`.** It reads like an
  input-sizing multiplier but is only ever consumed as a `gap:` value — the small
  gap between adjacent form bits (a label and its inline icon, footer action
  buttons, checkbox/radio group options). `$form-scale` is kept as a `!default`
  alias of `$form-gap`, so existing overrides keep working; it will be retired in
  a major. (pure-admin reads the gap through `var(--pc-form-gap, …)`, so it is
  also runtime-tunable.)

## [1.0.0-rc03] — 2026-08-21 [PUBLISHED]

### Changed

- **BREAKING — renamed the top-bar region tokens from `header` to `navbar`.** The
  foundation's top-region tokens named the bar as a *component block* rather than a
  layout region, which read as misleading once pure-admin's navbar component dropped its
  legacy `pa-header__*` block naming. Renamed:
  - SCSS variables: `$header-height` → `$navbar-height`, `$header-bg` → `$navbar-bg`,
    `$header-border-color` → `$navbar-border-color`, `$header-text` → `$navbar-text`,
    `$header-text-secondary` → `$navbar-text-secondary`,
    `$header-profile-name-color` → `$navbar-profile-name-color`,
    `$z-index-header` → `$z-index-navbar`.
  - CSS variables: `--pa-header-bg` → `--pa-navbar-bg`,
    `--pa-header-border-color` → `--pa-navbar-border-color`,
    `--pa-header-text` → `--pa-navbar-text`,
    `--pa-header-text-secondary` → `--pa-navbar-text-secondary`,
    `--pa-header-profile-name-color` → `--pa-navbar-profile-name-color`.
  - `$footer-height` still mirrors the bar height (now `$navbar-height`); component-header
    tokens (`$card-header-*`, `$table-header-*`) are unaffected.

### Removed

- **Dead `$header-brand-padding-left` variable.** Superseded by the navbar's flex `gap`;
  no live rule consumed it (only a stale comment referenced it).

## [1.0.0-rc02] — 2026-08-05 [PUBLISHED]

### Added

- **Reboot layer (`reboot.scss`) — the reset the foundation always assumed.** Emits
  `html { font-size: 10px }` (the 10px rem base every pure-css rem value is authored
  against — `$font-size-base: 1.6rem` is 16px *only* at a 10px root), a `box-sizing:
  border-box` reset, neutral base styling for standard elements (headings, paragraphs,
  links, lists, blockquotes, `hr`, `figure`), the `body` font/colour/background, and the
  `button/input/select/textarea/label { font: inherit }` reset. Relocated from
  pure-admin-core's `core-components/_base.scss` so it sits with the rem-scale variables
  that depend on it. Analogous to Bootstrap's Reboot.
- **New `reboot.css` build artifact** + `./reboot` export, and `reboot` is now part of the
  `pure-css.css` bundle (emitted before grid/utilities).
- **Themed scrollbars (`scrollbars.scss`).** The global `*::-webkit-scrollbar` + Firefox
  `scrollbar-width`/`scrollbar-color` styling (thin scrollbars coloured from the `--pa-*`
  cascade), relocated from pure-admin-core's `core-components/_scrollbars.scss`. Global browser
  chrome belongs with the foundation's consistent-appearance promise, so a standalone pure-css
  page gets the same themed scrollbars as a full pure-admin app instead of native ones. Part of
  the `pure-css.css` bundle, plus a standalone `scrollbars.css` artifact + `./scrollbars` export.

### Fixed

- **Standalone consumers no longer render 1.6× too large.** Before, the 10px base lived
  only in pure-admin-core, so a page linking `pure-css.css` (or `base.css`) on its own
  inherited the browser's 16px root and every rem was 1.6× oversized. The bundle now ships
  the 10px base itself, so the sizing scale is correct out of the box.

## [1.0.0-rc01] — 2026-08-04

Initial extraction of the CSS foundation out of `@keenmate/pure-admin-core`.

### Fixed

- **Border/rounded utilities now resolve (were inert).** `.border` / `.border-{top,right,bottom,left}`
  and `.rounded` / `.rounded-{lg,top,…}` referenced bare `--border-color` / `--border-radius`
  variables the framework never emits — so they fell back to a `currentColor` border and no radius
  (a latent bug inherited from pure-admin-core). Repointed them at the emitted `--pa-border-color` /
  `--pa-border-radius(-lg)` (themed from `--base-*`). Now `base.css` + `utilities.css` are
  **self-sufficient** — the border/radius utilities work standalone, no host shim.
- **`--pa-border-color` is now a live reference** — emitted as `var(--base-border-color, <literal>)`
  instead of a baked literal (it's a pure pass-through, no derivation lost). So it — and the `.border`
  utilities that read it — follow a **runtime** `--base-border-color` override (a theme or dark-mode
  class toggling it at `:root`/`.pa-mode-dark`), not just build-time themes.

### Added

- **`--base-*` theming contract** — `src/scss/variables/*` (the `$base-*` source of truth plus the
  derived typography/spacing/colors/layout/system/components modules) and
  `_base-css-variables.scss` (the mixin emitting `--base-*` and derived `--pa-*` custom properties).
- **Native flexbox grid** — `_pa-grid.scss` (`.pa-row` / `.pa-col`: percentage columns in 5%
  increments, intuitive fractions, container-query responsive variants, offsets, visibility helpers),
  relocated from pure-admin-core's `core-components/_grid.scss`. Replaces the legacy PureCSS
  `.pure-g` / `.pure-u-*` grid, which pure-admin had already stopped using — so pure-css ships the
  grid consumers actually use, not the deprecated one.
- **Utilities** — `utilities.scss` (spacing / flex / display / width-height classes) plus the generic
  `.font-family-system/-sans/-serif/-mono` classes from `_fonts.scss` (core keeps `_fonts.scss`
  standalone; here it `@use`s into utilities so all foundation utilities ship together). Adds
  `.gap-*` / `.gap-x-*` / `.gap-y-*` (flex/grid gap, same `$spacers` scale) — the one spacing family
  core lacked, needed to express flex layouts with utilities.
- **Build entries & artifacts** — `pure-css.scss` (full bundle), `base.scss` (variables only),
  `grid.scss` (grid only), and the existing `utilities.scss`, compiled to
  `dist/css/{pure-css,base,grid,utilities}.css`. `dist/` is committed for toolchain-free vendoring.
- Package tooling: `package.json` (`@keenmate/pure-css`, `exports` for `.`/`./base`/`./grid`/
  `./utilities`/`./scss`), `Makefile`, `README`, this changelog.

### Notes

- **pure-admin-core consumes this package** as its single source for the foundation (thin
  `@import`/`@forward` shims for the variables, `--base-*`/`--pa-*` emit mixins, utilities, and the
  grid). The two no longer carry duplicate copies, so compiled `--base-*` values and grid output
  match core's `dist/css/main.css` exactly.
