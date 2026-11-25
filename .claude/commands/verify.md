---
description: Verify everything since the last published release — naming, duplication, placement, --base-* contract sync, docs — before /publish
argument-hint: "[base-ref] [--fix]"
---

# /verify — review all changes since the last published release

Audit every change from the **last published release up to now** (commits **and**
uncommitted work) against this repo's conventions, before `/publish`. **Report
first; change nothing** unless the arguments contain `--fix` — and even then only
fix what's unambiguous (see "Fixing").

Arguments: **$ARGUMENTS** — optional base ref (default: last published tag), optional `--fix`.

## 1. Establish the range

- Base = the newest `v*` tag reachable from HEAD (each npm publish gets a `vX.Y.Z` tag):
  `git -c versionsort.suffix=-rc tag --list 'v*' --sort=-v:refname`, first one that
  `git merge-base --is-ancestor <tag> HEAD`. A ref in `$ARGUMENTS` overrides it.
- Cross-check against npm: `npm view @keenmate/pure-css dist-tags --json`. If npm has a
  **newer** version than the base tag, someone published without tagging (or from another
  machine) — say so prominently and ask which baseline to use.
- Collect the material:
  ```bash
  git log --format='%h %s' <base>..HEAD
  git diff --stat <base>            # base → working tree (commits + uncommitted)
  git status --short                # incl. untracked files
  ```

## 2. Run the mechanical gate

```bash
npm run build                         # dist/ must be current before the checks read it
node scripts/check-conventions.mjs    # add --base <ref> if overridden
```

Then run it once with `--all --quiet` to see the pre-existing (legacy) findings. You
need them in step 3 to tell new drift from code that follows an established local
pattern.

What it covers (don't re-do these by hand, interpret them):

| Rule | Checks |
|---|---|
| S1–S5 | SCSS naming (`pc-block__element--modifier`, `is-`/`has-` states), custom-property prefixes (`--base-*` / `--pc-*`), `var()` reads resolve or carry a `--base-*` fallback, hardcoded colours, unexplained `!important` |
| J1–J5 | JS hooks `data-pc-*`, runtime classes, bus events `domain:action`, `window.pureCss \|\| {}` guard / no globals, stray logging |
| X1 | stale names (`navbar-collapse.js`, `.pure-g`, `.pa-row`…) on changed lines |
| R1 | `dist/` equals a fresh compile |
| R2–R3 | entry points wired (build script, `build`, export, CLAUDE.md table); orphan partials; undocumented JS engines |
| **R4** | **`--base-*` names** match `../base-css-variables` (`check-base-parity.mjs`) |
| **R5** | **`--base-*` values**: `base-contract-check` from `../base-css-variables` run on the **compiled** CSS (it can't evaluate `#{$…}`, so never point it at `src/`). Findings name a `dist/` line — trace each back to its SCSS source |
| R6 | `components.json` / `COMPONENTS.md` regenerated |
| R7 | CHANGELOG WIP section vs `package.json` version vs last tag; previous section marked `[PUBLISHED]` |
| R8 | JS behaviour changed without an e2e spec change |
| R9 | new duplicate declarations in the compiled bundle (same selector + context + property in separate rules) |
| **R10** | **web-components-core ports** reviewed against core HEAD (`check-core-sync.mjs`, `scripts/core-sync.json`) |

If R4/R5 report "not found", the sibling `../base-css-variables` checkout is missing.
Say so: the contract sync was **not** verified, and you can't call the release clean.
Also run `git -C ../base-css-variables log -1 --format='%h %s'` and compare its
`package.json` version to the version pure-css says it mirrors (CLAUDE.md /
CHANGELOG). If the sibling is on a newer contract than pure-css claims, flag it.

R10 runs `check-core-sync.mjs` (the web-components-core ports, `scripts/core-sync.json`,
`docs/CORE-SYNC.md`): a group whose core sources changed since its `baseline` is an error.
Report which groups and run `npm run check:core-sync` for the commit list. Fix = port or
review, then bump the baseline — never bump without looking. If R10 warns "not found", the
sibling `../web-components-core` is missing: the ports were **not** verified — say so.

## 3. Judgment review — read the diff, hunk by hunk

Read `git diff <base>` (plus untracked files in full). For each change, check:

### Naming
- Does it follow the conventions above **and** the surrounding code's vocabulary? For
  example, `-color` suffix on role colours (`--pc-primary-color`), `-bg` for surfaces,
  the `text-color-1..4` steps, `--pc-local-*` only for runtime-mutated state.
- A J2/S1 warning on a class that **already exists** in the legacy set (e.g.
  `sidebar-hidden`, `sidebar-visible`, `loaded`, shared with pure-admin's body-state
  contract) is consistent reuse, not new drift. Say that, and suggest an `ALLOW` entry
  (with reason) in `scripts/check-conventions.mjs`. A **new** unprefixed name is a finding.
- New `--base-*` token? It must exist in `../base-css-variables/base-variables.css`
  **first** (CLAUDE.md going-forward rule). R4 catches the name; you check that the
  CHANGELOG says which contract version it mirrors.

### Duplication
- For every new rule, mixin, function, token, or JS helper, **grep for an existing
  equivalent** (`Grep` the property/value pairs, the token's `$`-source, similar function
  bodies across `src/js/*.js`). Report near-duplicates with both locations.
- A new `$variable` that equals an existing one (`$x: $base-page-bg` when `$y` already is
  that) → reuse the existing one.
- Same selector styled in two partials → one owner.
- JS: re-implemented viewport / overlay / menu / event-bus logic that `pure-css.js`
  already provides (`pureCss.viewport`, `.overlay`, `.menus`, `.events`, `.config`) →
  use the runtime.
- R9 output: decide per item whether the override is intentional (state/responsive
  layering) or dead code.

### Placement (logical blocks)
- **Right file:** tokens and `$`-defaults in `variables/*` (`_base.scss` holds only
  `$base-*` contract mirrors; derived values in `_colors` / `_layout` / …). Emission in
  `_base-css-variables.scss`, in the right mixin: base `--pc-*` →
  `output-pc-css-variables`, component `--pc-*` → `output-pc-component-variables`
  (pure-admin's contract, **not** emitted by pure-css bundles). Navbar / sidebar /
  layout rules in their own partials. `*-states` / `*-responsive` partials hold state
  and breakpoint variants, not base styling. Utilities only in `utilities.scss`. Grid
  only in `_pa-grid.scss`.
- **Right bundle:** shell partials go into `pure-css.scss` only, never `base` / `grid` /
  `utilities`. A new entry point needs the full wiring (R2).
- **Right spot within the file:** new code sits in the section whose `// ===` header /
  comment block it belongs to, next to its siblings (element rules with their block,
  modifiers after the element, states in the states section). Flag code appended at
  the end of a file when a matching section exists earlier.
- `variables/_index.scss` order: `base` first, then derived modules.
- JS: behaviour in the engine that owns it (fit → `fit.js`, dropdowns →
  `navbar-dropdown.js`, …), engines registered via `pureCss.components`, config read
  from `pureCss.config`. A new engine file is documented in CLAUDE.md's runtime list.

### Contracts (from CLAUDE.md / memory)
- Shell CSS reading a component `--pc-*` token **must** carry a `--base-*` fallback
  (`var(--pc-navbar-bg, var(--base-main-bg))`). Pick the fallback by tracing the
  token's `$`-var to the `$base-*` it derives from.
- 10px rem base; RTL-safe logical properties (`inset-inline-*`, `margin-inline-*`) in
  shell code; no-JS-safe static fallbacks for anything the runtime toggles.
- The `@import` / `!default` mechanism in `variables/_index.scss` stays; don't "fix" it.
- Parity with pure-admin-core: a change to shared variables, grid output, or the shell
  affects pure-admin and keen-docs too. Note anything they'll need to re-vendor or adapt.

### Docs and history
- Every substantive commit / uncommitted change appears in the WIP CHANGELOG section.
  List the uncovered ones; **don't invent entries**.
- CLAUDE.md / README statements made stale by the change (file lists, artifact counts,
  rule descriptions). Also check `.claude/commands/publish.md`'s per-repo sections.
- Commit messages: read `git log <base>..HEAD`. Flag WIP/fixup commits worth squashing
  before release.

## 4. Report

```
/verify — <base>..working tree · N commits · M files · package X.Y.Z

BLOCKERS      (must fix before /publish)   — every check-conventions error + judgment items of equal weight
SHOULD FIX    (naming / duplication / placement drift introduced in this range)
CONSIDER      (style, consistency, docs polish)
CONTRACT      R4 names: ✓/✗ · R5 values: ✓/✗ (N findings, traced to src) · base-css-variables @ <sha> <version>
LEGACY        one line: N pre-existing findings on unchanged lines (not blocking)
```

Each item: `file:line` (source, not `dist/`), what's wrong, and the concrete fix, for
example "move to `_sidebar-states.scss` § Collapsed" or "reuse `$sidebar-submenu-bg`
(`variables/_layout.scss:42`)". Group duplicates with both locations. End with a
verdict: **ready for /publish** or **not ready (N blockers)**.

## Fixing (`--fix` only)

Apply only fixes with exactly one correct answer: rebuild `dist/` (`npm run build`),
regenerate the catalog (`npm run catalog`), add a `[PUBLISHED]` marker the tag proves,
add a missing `--base-*` fallback whose `$`-source traces unambiguously, rename a stale
reference. Re-run `node scripts/check-conventions.mjs` afterwards and report what
changed. **Never** auto-fix naming renames of public classes/tokens (breaking for
consumers), moves between files, CHANGELOG prose, or anything in `../base-css-variables`.
Ask instead. Don't commit.
