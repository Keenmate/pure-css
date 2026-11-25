# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`@keenmate/pure-css` is the Keenmate CSS **foundation** — the `--base-*` theming
contract, the `.pc-row` / `.pc-col` flexbox grid, and the utility classes —
extracted from [`@keenmate/pure-admin-core`](https://github.com/Keenmate/pure-admin)
so it can be consumed standalone. As of 1.0.0-rc05 it also carries the **app
shell** (navbar, sidebar, layout container) and a small, dependency-free **JS
runtime** (`window.pureCss` plus the fit / navbar-dropdown / sidebar-resize /
container-breakpoint engines) that drives the shell's behaviour — so the
foundation is no longer CSS-only. The SCSS still compiles to `dist/css`; the JS
ships **as source** (`src/js/`, no build step) via the `./js` export. There is a
Playwright e2e suite (`e2e/`) but no runtime dependency beyond `sass`.
`pure-admin-core` now consumes this package as its single source for the
foundation (the shell + runtime included, via `@forward` shims), so the two must
not drift.

## Commands

```bash
make build      # or: npm run build — compile src/scss -> dist/css (all 7 artifacts)
make watch      # rebuild the bundle on change (npm run watch)
make sizes      # build, then print artifact byte sizes
make check      # build, then the pre-publish gate (npm run check) — see below
make verify     # clean + build + npm pack (what would be published)
npm run dev     # Vite demo + e2e server on :15200 (port from ../web-components/components.json)
npm test        # Playwright e2e (boots/reuses the dev server); core-interop.spec.ts
                #   needs ../web-components-core (skips without it: interop NOT verified)
npm run catalog # regenerate components.json / COMPONENTS.md (--check: report only)
make publish-rc # publish X.Y.Z-rcN under the `rc` dist-tag (does NOT move `latest`)
make publish    # publish as `latest`
```

Each output file has its own `build:*` npm script (e.g. `npm run build:grid`),
all thin `sass src/scss/<x>.scss dist/css/<x>.css` wrappers. To rebuild one
artifact after editing its source, run that single script rather than the full
`build`.

`dist/` is **committed** — consumers vendor the built CSS without a Sass
toolchain, so any SCSS change must be followed by a rebuild and the regenerated
`dist/` committed alongside it. Building requires no `npm install` beyond `sass`.

**Before publishing:** `scripts/check-conventions.mjs` checks everything since the
last published `v*` tag: naming (`pc-*` BEM, `--base-*` / `--pc-*`, `data-pc-*`,
bus events), `var()` fallbacks, `dist/` + catalog freshness, `--base-*` name and
value parity with `../base-css-variables`, CHANGELOG state, new duplicate rules.
Errors block; deliberate exceptions go in its `ALLOW` list with a reason. The
`/verify` command runs it and adds the judgment review (duplication, placement,
docs); `/publish` step 7 runs it too.

Note on Windows: the Makefile pins the recipe shell to Git's full `bash.exe`
because GNU make otherwise picks a bare `sh.exe` that breaks npm/npx shims.

## Architecture

### The theming cascade — single source of truth

The core idea: **one block of variable overrides re-themes everything.**

1. `src/scss/variables/_base.scss` defines `$base-*` SCSS variables (accent,
   text, background, border, input, typography, radius…). These are the
   **source of truth**, all declared with `!default`.
2. Other `variables/*` modules (`_colors`, `_typography`, `_components`, …)
   **derive** framework values from `$base-*`.
3. `_base-css-variables.scss` emits those as CSS custom properties at `:root`.
   It defines four mixins but **the foundation bundle only calls the first two**:
   - `output-base-css-variables` — the `--base-*` web-component bridge.
   - `output-pc-css-variables` — the **base** `--pc-*` tokens ONLY (surfaces,
     text, accent, links, border, the semantic role identities + their utility
     text colours, the theme palette slots, the radius scale). This is pure-css's
     whole runtime contract.
   - `output-pc-component-variables` + `output-pc-alert-variables-{light,dark}` —
     the **component** `--pc-*` tokens (buttons, cards, tables, alerts, badges,
     panels, command palette, multiselect, sentiment scale, form spacing, …).
     These are **pure-admin's** contract: defined here (they read the shared
     `$`-variable vocabulary, so they must be authored where it's in scope) but
     **NOT emitted by pure-css's own bundles** — `base.scss` / `pure-css.scss`
     don't call them. Consumers that ship the components opt in.
4. Downstream web/svelte components read them through fallback chains
   (`--ms-accent-color: var(--base-primary-color, #3b82f6)`).

A **theme** is nothing more than a set of `--base-*` values (or `$base-*`
overrides compiled in). Because pure-admin-core, its `--pc-*` component
variables, and every Keenmate component all read the same variables, overriding
`--base-*` re-themes all of them at once.

**The canonical `--base-*` contract lives in `@keenmate/base-css-variables`** (sibling
repo `../base-css-variables`, a plain-CSS `light-dark()` file for standalone web
components). That package is the **parent**; pure-css's `$base-*` SCSS is a *mirror* of
it — pure-css conforms, it does not own the list. The default values track pure-admin
**Corporate** (slate surfaces) with a blue-500 primary `#3b82f6` (base-css-variables
2.0.0-rc05; was Corporate's sky `#0ea5e9`). **Going-forward rule: author a new
`--base-*` token in base-css-variables FIRST, then mirror it into `_base.scss` + the
emit mixin.** `scripts/check-base-parity.mjs` guards this — it fails if pure-css's
emitted `--base-*` names drift from the contract (4 dead tokens are allow-listed).
Run it after any `--base-*` change: `node scripts/check-base-parity.mjs` (builds read
`dist/css/base.css`, so `npm run build` first).

### The variables module (`@use` / `@forward` + `!default`)

Since 2.0.0-rc01 there is no `@import` in `src/scss` (the old pipeline silently
dropped some theme overrides). `variables/_index.scss` `@forward`s every
variables module, so the whole `$`-vocabulary is ONE configurable module. Each
derived module (`_colors`, `_layout`, `_system`, `_typography`, …) must
`@use 'base' as *` itself to see `$base-*` — forgetting it is an "Undefined
variable" build error. A theme configures the module once, before anything else
loads it:

```scss
@use '@keenmate/pure-css/scss/variables' with ($base-primary-color: #4f46e5);
```

Every later `@use` of the index (the entry points, pure-admin-core) gets that same
configured instance, and the derived `!default`s compute from the overrides.
Order in `_index.scss` matters: `base` first, then the modules that derive from it.
(The build scripts still pass `--silence-deprecation=import`; it's a leftover.)

### Entry points → dist artifacts

Each top-level `src/scss/*.scss` compiles to one `dist/css/*.css`, mirrored by
the package `exports` map:

| Source | Output | Emits |
| --- | --- | --- |
| `pure-css.scss` | `pure-css.css` | everything (the common bundle) |
| `base.scss` | `base.css` | only `:root` `--base-*`/`--pc-*` defaults |
| `reboot.scss` | `reboot.css` | `html { font-size: 10px }` + box-sizing reset + neutral element styling |
| `component-reset.scss` | `component-reset.css` | the **Shadow-DOM** counterpart to reboot: a `:host` reset (box-sizing + inherited typography pinned to `--base-*`) a web component adopts into its shadow root so the host page can't bleed in. Sets no `rem` base; pair with `base`. |
| `scrollbars.scss` | `scrollbars.css` | themed thin scrollbars (colored from `--pc-*`) |
| `grid.scss` | `grid.css` | `.pc-row` / `.pc-col-*` (via `_pa-grid.scss`) |
| `utilities.scss` | `utilities.css` | spacing / flex / display / width-height / `.font-family-*` |

Partials (`_`-prefixed) are shared building blocks: `_base-css-variables.scss`,
`_pa-grid.scss`, `_fonts.scss`, the app-shell partials (`_navbar*`, `_sidebar*`,
`_layout-*`, `_resize-handle`, `_fit-flyout`), and everything under `variables/`.

### The app shell + JS runtime

The **app shell** — navbar (`_navbar.scss`, `_navbar-elements.scss`), sidebar
(`_sidebar.scss`, `_sidebar-states.scss`), layout container
(`_layout-container.scss`, `_layout-responsive.scss`), the shared resize-handle
mixin (`_resize-handle.scss`, mixin-only, emits nothing), and the fit-engine
flyout sink (`_fit-flyout.scss`) — is `@use`d into the **`pure-css.css` bundle
only**. It is *not* part of `base.css` / `grid.css` / `utilities.css`, and there
is no standalone shell artifact.

Its **behaviour** lives in `src/js/`, shipped as source (no build) via the
`./js` export — `pure-css.js` installs the `window.pureCss` runtime (event bus,
viewport / colour-scheme / device sources, overlay primitives, open-menu
registry, shared `config`, `components.initAll`) and the engines hang off it:
- `fit.js` — the Fit engine (`data-pc-fit`); it also absorbed the former
  `navbar-collapse.js` (nav folding via `data-pc-fit-nav`), so there is **no
  `navbar-collapse.js`** — comments/markup naming it are stale.
- `navbar-dropdown.js` — tap-toggle nav dropdowns/submenus (`.is-open`).
- `sidebar-drawer.js` — the sidebar as a drawer (mobile layout + `body.sidebar-overlay`),
  opened as a `pureCss.overlay` layer.
- `sidebar-resize.js` — drag-to-resize the sidebar.
- `sidebar-flyout.js` — submenu flyouts for the icon-collapsed sidebar.
- `container-breakpoint.js` — container-query breakpoint driver.
- `position.js` — `pureCss.position.anchor()`, placement of floating panels (a port,
  see below). Needs `vendor/floating-ui.min.js` (Floating UI 1.8.0, vendored unmodified).

Two layout signals, don't mix them up: `pureCss.viewport.breakpoint` is the
**layout** bucket by window width (`mobile` ≤ 768 / `tablet` ≤ 1024 / `desktop`,
the same lines as the `@media` rules and web-components-core's `env.breakpoint`;
`viewport:breakpoint` fires only on a flip). `pureCss.device.class` is **what kind
of device** (capability: a mouse is `desktop` at any width). Code that needs "are
we in the mobile layout" reads `viewport.breakpoint` — don't re-derive it from
`innerWidth`. Every overlay opens through `pureCss.overlay.open()` (see
`OVERLAY_PLAN.md` one level up), menus included: a menu opens through
`pureCss.menus.open(panel, trigger, opts)` (a `{ group: 'menu', raise: true }` layer,
placed by `position.anchor`, optional `portal`) and does NOT add its own Esc /
outside-click listeners. `pureCss.menus` register / closeOthers is only the bridge
for menus that aren't layers yet.
`demo/menus-overlays.html` is the manual test bench for all of it.

**Same core as web-components-core (`../web-components-core`).** pure-css and the
web components stay independent (no code import either way), but where they do the
same job the logic is the same, so a bug found in one is fixed in both:
- `position.js` is a **port** of core's `src/positioning/anchor.ts` +
  `containing-block.ts` (+ `overlay-container.ts`, `dom/composed-tree.ts`): same option names, defaults,
  middleware order, same Floating UI version. Its header records the core version /
  commit it was ported from. Change one → change the other, and bump that line.
- The overlay stack speaks core's `km-overlay-activate` event (`src/overlay/active-overlay.ts`):
  every layer announces itself in the default group; activations from others close our
  `'menu'` layers. `ALL_GROUPS` is `Symbol.for('km-overlay-all-groups')` (core rc18+); the
  older per-bundle `Symbol()` is still matched by description. An activation listing our
  source in `detail.ancestors` (core rc19) doesn't close our menus. Not joined (optional):
  core's open-overlays registry (`Symbol.for('@keenmate/web-components-core:open-overlays')`).
- `overlay.lockBodyScroll` ↔ core's `src/overlay/scroll-lock.ts`: ONE lock, shared state on
  `globalThis[Symbol.for('km-scroll-lock')] = { count, saved: { scrollX, scrollY, style, body?, rootStyle? } | null }`.
  Both sides pin the same seven body properties (`position top left right width overflow
  padding-right`, the last grown by the scrollbar width = root `clientWidth` after − before the pin)
  plus `<html>` `overflow-x: hidden` (saved in `rootStyle`), restore them on `saved.body`
  (else the current body), and only on 0→1, unpin only on 1→0, so either side can undo the other's pin. Don't add
  a property to the pin (or an attribute) on one side only.
- `device.class` ↔ core `classifyDevice`; `viewport.breakpoint` ↔ core `env.breakpoint`
  (768 / 1024 from `--base-breakpoint-*`, changed in SCSS, not at runtime). pure-css
  deliberately ignores core's runtime `configureBreakpoints()` / `km-breakpoints-change`:
  `viewport.breakpoint` must match the compiled `@media` lines, which can't move;
  `overlay.observeKeyboardInset` ↔ core's.
- Core's CHANGELOG flags changes to `anchor.ts` / `containing-block.ts` with
  "pure-css port affected": carry those into `position.js`.
- **What's ported is tracked**: `scripts/core-sync.json` lists every port (core sources →
  local file, the core commit it was last reviewed against); `npm run check:core-sync` flags
  the groups core changed since (same script as svelte-treeview), and `npm run check` fails on
  them (rule R10) — so a core release blocks publishing until it's reviewed. After porting / reviewing,
  bump the group's `baseline`. Routine and current status: `docs/CORE-SYNC.md`. A new port goes
  into the manifest in the same commit.

The runtime is load-order-safe (`window.pureCss = window.pureCss || {}`) and
stands alone when pure-admin is absent; `pure-admin.js` adopts the same buses by
reference when it loads on top. Shell CSS is authored **no-JS-safe** (static
fallbacks), so the styling degrades rather than breaks without the runtime.

### Key contracts to preserve

- **10px rem base.** Every rem value assumes `html { font-size: 10px }` from
  `reboot.scss`. The spacing scale in `utilities.scss` (`$spacers`, `1: 0.25rem`
  = 4px … `20: 5rem` = 80px) depends on this.
- **The grid** (`_pa-grid.scss`) is flexbox columns in 5% increments plus
  fractions (`.pc-col-1-3`, `.pc-col-2-3`), with container-query responsive
  variants (`.pc-col-md-*`) and RTL-aware gutters. It replaced the legacy Pure
  `.pure-g` / `.pure-u-*` grid.
- Border/rounded utilities consume the emitted `--pc-border-*` variables so
  `base.css` + `utilities.css` render correct borders standalone.

### Provenance / drift

The SCSS was extracted from pure-admin-core's `src/scss`. One intentional
difference: `utilities.scss` here `@use`s `_fonts.scss` so `.font-family-*`
ships with the utilities, whereas core keeps `_fonts.scss` standalone.
`_rtl-helpers.scss` and the component layer stay in core. When changing shared
variables or grid output, keep parity with core in mind — the compiled values
are expected to match.

**Consumers.** Two known consumers share this one `--base-*` layer:
`pure-admin-core` (uses pure-css as its foundation source) and `keen-docs`
(the docs site, sibling repo `../keen-docs` — a concrete instance of the
"docs site" case and a driving reason for the extraction). Changes to shared
variables, the grid, or utility output affect both.
