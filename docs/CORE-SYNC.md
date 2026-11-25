# What we take from web-components-core — and how to keep it current

pure-css doesn't depend on `@keenmate/web-components-core` (it ships plain-JS source with no
build step, and a CSS foundation shouldn't pull a custom-element runtime), but where it does the
same job as core the logic is the same, so a page with pure-css and web-* components behaves as
one: one scroll lock, one "one overlay open at a time" channel, the same placement, the same
device class and breakpoint lines. That logic is **ported** by hand into `src/js/`, and ports go
stale silently. This file + a manifest make it checkable. Same mechanism (and the same check
script) as svelte-treeview's `docs/CORE-SYNC.md`.

## The pieces

| Kind | What | Where |
|---|---|---|
| **manifest** | every ported behaviour, its core sources, the core commit it was last synced or reviewed against | [`scripts/core-sync.json`](../scripts/core-sync.json) |
| **check** | compares against `../web-components-core` (git checkout) | `npm run check:core-sync` (`--verbose` also lists commits behind an up-to-date group); also rule R10 of `npm run check`, so a flagged group blocks publishing |

Every group is a **mirror**: a hand-port with no shared file (core is TypeScript modules, pure-css
one ES5 file per area). A group is flagged when its core sources changed since `baseline`. Fix =
read the listed core commits, port what applies to pure-css (or note in the group's `note` why
not), run the e2e specs for it, then bump the baseline.

## Routine (each core release, or before an rc of this package)

1. `git -C ../web-components-core pull` and `npm run check:core-sync`.
2. For each `CHECK` group: read the commits (`git -C ../web-components-core show <hash> -- <file>`),
   port what applies, run the specs (`e2e/position.spec.ts`, `overlay.spec.ts`, `menus.spec.ts`,
   `core-interop.spec.ts`), then **bump the group's `baseline`** to the core commit you compared
   against. Bumping is the "reviewed" stamp — bump only after looking. A commit that doesn't
   apply (a rename in a part pure-css doesn't port) still counts as reviewed.
3. `positioning`: also bump the "Ported from …" line in `src/js/position.js`'s header, and check
   core's `@floating-ui/dom` version against `src/js/vendor/floating-ui.min.js`.
4. Public API changes that come with it: CHANGELOG, README, CLAUDE.md ("Same core as
   web-components-core").
5. Adding a new port: add it to the manifest in the same commit.

Downstream: keen-pure-admin vendors `position.js` / `pure-css.js` as `position_core.js` /
`pure_css_core.js`, and svelte-pure-admin types the API in `global.d.ts` — a port here means a
re-vendor / type update there.

## Status (2026-11-14, core 1.0.0-rc23 @ 4996fd4)

Nothing is in sync yet — the manifest was added today with honest baselines:

- **positioning** (65d3a22): theme inheritance gains `data-context-theme` / `data-motion` and stops
  above a resolved host (355f374, bb990ed); default `offset` = `--base-dropdown-offset` (85d7098);
  `lockPlacement: true` → `'initial'` (4cb9530); `fallbackPlacements` and `destroy()` restoring the
  sizes it wrote (41c3cf3). 594d80d / f6596f6 don't apply (menu sheet, company name).
- **scroll lock** (65d3a22): `<html>` `overflow-x: hidden` + `saved.rootStyle` (0b98869); the
  scrollbar measured before / after pinning (c6c3937).
- **overlay coordination** (65d3a22): outside click decided at click end (41c3cf3, 78a0ef5),
  `claimBackEntry()` (29657cb, dc61f98) — both tied to joining core's overlay tree, which waits for
  core to document the registry entry shape. 70ee86a is a helper move.
- **keyboard inset** (e831fb2): pinch-zoom skip, inline-style restore, the panel's own window (9f483df).
- **device + breakpoint** (4303233): a soft keyboard can't flip a tablet to mobile (9d504bc, V-05);
  late breakpoint tokens (cc1b6d7, V-13) to review; 6ebc6ce / 8feae17 / 03ca5d7 to review.
