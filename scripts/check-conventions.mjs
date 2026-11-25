#!/usr/bin/env node
// ============================================================================
// check-conventions.mjs — pre-publish gate: everything since the last release
// ============================================================================
// Mechanical half of `/verify` (.claude/commands/verify.md). Scope is the last
// PUBLISHED release → now: the newest `v*` git tag reachable from HEAD (tags are
// cut per npm publish), diffed against the WORKING TREE, so committed and
// uncommitted work are both covered.
//
// Line rules (naming, fallbacks, hardcoded colours, JS hooks) only FAIL on lines
// changed since that tag — legacy names elsewhere are reported with --all but
// never block a release. Repo rules (dist / catalog freshness, --base-* contract
// sync, entry-point wiring, CHANGELOG state, new duplicate rules in the compiled
// bundle, the web-components-core ports in scripts/core-sync.json) always run.
//
// Usage:
//   node scripts/check-conventions.mjs [--base <ref>] [--all] [--quiet]
//     --base <ref>  diff against <ref> instead of the last published tag
//     --all         also list findings on unchanged lines (informational)
//     --quiet       print only errors and warnings, no OK lines
// Exit 1 on any error. Warnings are for the reviewer (/verify) to judge.
// ============================================================================

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve, relative, basename } from 'node:path';
import * as sass from 'sass';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const ALL = args.includes('--all');
const QUIET = args.includes('--quiet');

const git = (...a) => execFileSync('git', ['-c', 'core.safecrlf=false', ...a],
  { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');
const rel = (p) => relative(ROOT, p).replace(/\\/g, '/');

// Intentional exceptions. Every entry needs a reason — this is the place to
// record a deliberate break from the conventions, not to silence noise.
const ALLOW = [
  { rule: 'S2', match: /^--pa-icon-/, reason: 'icon-hover reads pure-admin\'s --pa-icon-* glyph contract' },
  { rule: 'S3', match: /^--pa-icon-/, reason: 'icon-hover reads pure-admin\'s --pa-icon-* glyph contract' },
  { rule: 'S1', match: /^pa-icon$/, reason: 'icon-hover targets pure-admin\'s .pa-icon glyphs' },
  // The body-state classes predate the pc- prefix and are shared with pure-admin,
  // keen and svelte (they toggle them); renaming them is a cross-repo breaking change.
  ...['S1', 'J2'].map((rule) => ({ rule, match: /^(sidebar-(hidden|visible|overlay)|loaded)$/, reason: 'shared body-state contract with pure-admin / wrappers' })),
  { rule: 'J1', match: /^(theme|bs-theme|context-theme|motion)$/, reason: 'data-theme / data-context-theme / data-motion are the web components\' scheme + motion attributes (C-CS-10), data-bs-theme Bootstrap\'s; position.js copies them onto portaled panels (as core\'s inheritTheme does)' },
  ...['S1', 'J2'].map((rule) => ({ rule, match: /^active$/, reason: 'the burger\'s open state, styled by _navbar-elements.scss .pc-navbar__burger.active' })),
];
// Third-party code shipped as-is (src/js/vendor/): not ours to lint or document per file.
const isVendor = (f) => /(^|\/)src\/js\/vendor\//.test(f.replace(/\\/g, '/'));
const allowed = (rule, subject) => ALLOW.some((a) => a.rule === rule && a.match.test(subject));

// ---------------------------------------------------------------- findings
const findings = [];
// Line rules pass the source line; repo rules are always in scope (`repo`).
const add = (level, rule, file, line, msg, repo = rule.startsWith('R')) => findings.push({ level, rule, file, line, msg, repo });
const ok = [];

// ---------------------------------------------------------------- baseline
function lastPublishedTag() {
  const tags = git('-c', 'versionsort.suffix=-rc', 'tag', '--list', 'v*', '--sort=-v:refname').split('\n').filter(Boolean);
  for (const t of tags) {
    try { git('merge-base', '--is-ancestor', t, 'HEAD'); return t; } catch { /* not on this branch */ }
  }
  return null;
}
const BASE = opt('--base') ?? lastPublishedTag();
if (!BASE) {
  console.error('✗ no v* tag reachable from HEAD — pass --base <ref>');
  process.exit(2);
}
const commits = git('log', '--oneline', `${BASE}..HEAD`).split('\n').filter(Boolean);

// Changed lines per file: base → working tree, plus untracked files (all lines).
const changed = new Map(); // file -> Set(lineNo) | 'all'
{
  let file = null;
  for (const l of git('diff', '-U0', '--no-color', '--no-ext-diff', BASE).split('\n')) {
    if (l.startsWith('+++ ')) { file = l === '+++ /dev/null' ? null : l.slice(6); if (file) changed.set(file, new Set()); continue; }
    const h = file && /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(l);
    if (h) { const s = +h[1], n = h[2] === undefined ? 1 : +h[2]; for (let i = s; i < s + n; i++) changed.get(file).add(i); }
  }
  for (const f of git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean)) changed.set(f, 'all');
}
const isChanged = (file, line) => { const c = changed.get(file); return c === 'all' || (c instanceof Set && c.has(line)); };
const changedFiles = [...changed.keys()];
const touched = (re) => changedFiles.filter((f) => re.test(f));

// ---------------------------------------------------------------- helpers
const walk = (dir) => readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((d) =>
  d.isDirectory() ? walk(`${dir}/${d.name}`) : [`${dir}/${d.name}`]);

/** Blank comments, keep newlines/offsets so line numbers survive. */
function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[\s;{}])\/\/.*$/gm, (m, pre) => pre + ' '.repeat(m.length - pre.length));
}

/** Declared custom properties in compiled CSS. */
const declaredIn = (css) => new Set([...css.matchAll(/(--[A-Za-z0-9_-]+)\s*:/g)].map((m) => m[1]));

/** Minimal CSS rule walker: [{ key: '@media…|selector', props: [[name, value]] }]. */
function parseRules(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [], stack = [];
  let buf = '', quote = null, paren = 0, cur = null;
  const flushDecl = () => {
    const d = buf.trim(); buf = '';
    if (!cur || !d) return;
    const i = d.indexOf(':');
    if (i > 0) cur.props.push([d.slice(0, i).trim(), d.slice(i + 1).trim()]);
  };
  for (const ch of css) {
    if (quote) { buf += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue; }
    if (ch === '(') paren++; else if (ch === ')') paren--;
    if (paren > 0) { buf += ch; continue; }
    if (ch === '{') {
      const prelude = buf.trim().replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', '); buf = '';
      if (prelude.startsWith('@')) { stack.push(prelude); cur = null; continue; }
      cur = { key: [...stack, prelude].join(' | '), props: [] }; rules.push(cur); stack.push(prelude); continue;
    }
    if (ch === ';') { flushDecl(); continue; }
    if (ch === '}') { flushDecl(); stack.pop(); cur = null; continue; }
    buf += ch;
  }
  return rules;
}

/** Same selector (same @-context) declaring the same property in two separate rules. */
function duplicateDecls(css) {
  const seen = new Map(), out = new Map();
  parseRules(css).forEach((r, idx) => {
    for (const [p, v] of r.props) {
      const k = `${r.key} :: ${p}`;
      const prev = seen.get(k);
      if (prev && prev.idx !== idx) out.set(k, prev.v === v ? 'repeated with the same value' : `overridden (${prev.v} → ${v})`);
      seen.set(k, { idx, v });
    }
  });
  return out;
}

// ---------------------------------------------------------------- compiled state
const DIST = 'dist/css';
const distFiles = existsSync(join(ROOT, DIST)) ? readdirSync(join(ROOT, DIST)).filter((f) => f.endsWith('.css')) : [];
const emitted = new Set(distFiles.flatMap((f) => [...declaredIn(read(`${DIST}/${f}`))]));
const emittedBase = existsSync(join(ROOT, DIST, 'base.css')) ? declaredIn(read(`${DIST}/base.css`)) : new Set();

// ============================================================ LINE RULES — SCSS
const BEM = /^pc-[a-z0-9]+(-[a-z0-9]+)*(__[a-z0-9]+(-[a-z0-9]+)*)?(--[a-z0-9]+(-[a-z0-9]+)*)?$/;
const STATE = /^(is|has)-[a-z0-9]+(-[a-z0-9]+)*$/;
const UNPREFIXED_OK = new Set(['src/scss/utilities.scss', 'src/scss/_fonts.scss']); // utilities are unprefixed by design
const TOKEN_FILES = /^src\/scss\/(variables\/|_base-css-variables\.scss$)/;

for (const file of walk('src/scss').filter((f) => f.endsWith('.scss'))) {
  if (!ALL && !changed.has(file)) continue;
  const raw = read(file).split('\n');
  const lines = stripComments(read(file)).split('\n');

  // S1 — class naming on selector lines (a `{` line plus the `,`-continued lines above it)
  if (!UNPREFIXED_OK.has(file)) {
    lines.forEach((l, i) => {
      const t = l.trim();
      if (!t.endsWith('{') || t.startsWith('@')) return;
      let j = i; const sel = [t.slice(0, -1)];
      while (j > 0 && lines[j - 1].trim().endsWith(',')) sel.unshift(lines[--j].trim());
      // Drop the whole interpolated class token (.pc-col-#{$i}), not just the #{…} part.
      const text = sel.join(' ').replace(/[\w.-]*#\{[^}]*\}[\w-]*/g, ' ');
      for (const m of text.matchAll(/(?<![\w-])\.(-?[A-Za-z_][\w-]*)/g)) {
        const c = m[1];
        if (BEM.test(c) || STATE.test(c) || allowed('S1', c)) continue;
        add('warn', 'S1', file, i + 1, `class .${c} — expected pc-block__element--modifier or an is-/has- state`);
      }
      for (const m of text.matchAll(/&((?:__|--|-)[A-Za-z0-9-]*)/g)) {
        if (/^(__[a-z0-9]+(-[a-z0-9]+)*)?(--[a-z0-9]+(-[a-z0-9]+)*)?$/.test(m[1]) && m[1]) continue;
        add('warn', 'S1', file, i + 1, `nested suffix &${m[1]} — BEM suffixes are &__element / &--modifier`);
      }
    });
  }

  lines.forEach((l, i) => {
    const line = i + 1;
    // S2 — custom-property declarations: --base-* / --pc-* (runtime state: --pc-local-*)
    for (const m of l.matchAll(/(?:^|[\s{;(])(--[A-Za-z0-9_-]+)\s*:/g)) {
      const n = m[1];
      if (/^--(base|pc)-[a-z0-9]+(-[a-z0-9]+)*$/.test(n) || allowed('S2', n)) continue;
      add('warn', 'S2', file, line, `custom property ${n} — declare --base-* (contract) or --pc-* (framework), lowercase-kebab`);
    }
    // S3 — var() reads must resolve: emitted somewhere, or carry a --base-* fallback
    for (const m of l.matchAll(/var\(\s*(--[A-Za-z0-9_-]+)\s*([,)])/g)) {
      const [, n, sep] = m;
      const fallback = sep === ',' ? l.slice(m.index + m[0].length).trim() : null;
      if (allowed('S3', n) || emitted.has(n)) continue;
      if (n.startsWith('--base-')) {
        add('error', 'S3', file, line, `${n} is not emitted by base.css — not in the --base-* contract (author it in base-css-variables first)`);
      } else if (!fallback) {
        add('error', 'S3', file, line, `${n} is never emitted and has no fallback — dangling, or a component token missing its --base-* fallback`);
      } else if (n.startsWith('--pc-') && !/^var\(\s*--(base|pc)-/.test(fallback)) {
        add('warn', 'S3', file, line, `${n} is not emitted by pure-css — its fallback should be a --base-* token, not a literal`);
      }
    }
    // S4 — hardcoded colours outside the token layer
    if (!TOKEN_FILES.test(file)) {
      const t = l.replace(/url\([^)]*\)/g, '');
      const hit = t.match(/#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|oklch|oklab)\(\s*[\d.][^)]*\)/);
      if (hit && !/^\s*\$/.test(t)) add('warn', 'S4', file, line, `hardcoded colour ${hit[0]} — read a --base-* / --pc-* token (or a $variable) instead`);
    }
    // S5 — !important needs a reason on the same or previous line
    if (/!important/.test(l) && !/\/\/|\/\*/.test(raw[i] + (raw[i - 1] ?? '')) && !/^src\/scss\/(reboot|utilities)\.scss$/.test(file)) {
      add('warn', 'S5', file, line, '!important without a comment saying why');
    }
  });
}

// ============================================================ LINE RULES — JS
for (const file of walk('src/js').filter((f) => f.endsWith('.js') && !isVendor(f))) {
  if (!ALL && !changed.has(file)) continue;
  stripComments(read(file)).split('\n').forEach((l, i) => {
    const line = i + 1;
    // J1 — data attributes are data-pc-* / dataset.pc*
    for (const m of l.matchAll(/(?<![\w-])data-([a-z0-9-]+)/g)) {
      if (!m[1].startsWith('pc-') && !allowed('J1', m[1])) add('warn', 'J1', file, line, `data-${m[1]} — runtime hooks are data-pc-*`);
    }
    for (const m of l.matchAll(/\.dataset\.([A-Za-z]+)/g)) {
      if (!/^pc[A-Z]/.test(m[1])) add('warn', 'J1', file, line, `dataset.${m[1]} — runtime hooks are dataset.pc* (data-pc-*)`);
    }
    // J2 — classes the runtime toggles/queries are pc-* or is-/has- states
    for (const m of l.matchAll(/classList\.(?:add|remove|toggle|contains|replace)\(([^)]*)\)/g)) {
      for (const s of m[1].matchAll(/['"`]([^'"`]+)['"`]/g)) {
        if (!BEM.test(s[1]) && !STATE.test(s[1]) && !allowed('J2', s[1])) add('warn', 'J2', file, line, `class '${s[1]}' — expected pc-* or an is-/has- state`);
      }
    }
    for (const m of l.matchAll(/(?:querySelector(?:All)?|closest|matches)\(\s*['"`]([^'"`]+)['"`]/g)) {
      for (const c of m[1].matchAll(/(?<![\w-])\.([A-Za-z_][\w-]*)/g)) {
        if (!BEM.test(c[1]) && !STATE.test(c[1]) && !/^pa-/.test(c[1]) && !allowed('J2', c[1])) add('warn', 'J2', file, line, `selector class .${c[1]} — expected pc-* or an is-/has- state`);
      }
    }
    // J3 — bus events are domain:action, lowercase-kebab
    for (const m of l.matchAll(/\.(?:emit|on|off|once)\(\s*['"`]([^'"`]+)['"`]/g)) {
      if (!/^[a-z]+(-[a-z]+)*:[a-z]+(-[a-z]+)*$/.test(m[1])) add('warn', 'J3', file, line, `event '${m[1]}' — bus events are domain:action (e.g. sidebar:resize)`);
    }
    // J4 — the runtime namespace is shared and load-order-safe
    if (/window\.pureCss\s*=(?!=)/.test(l) && !/window\.pureCss\s*\|\|/.test(l)) {
      add('error', 'J4', file, line, 'window.pureCss assigned without `window.pureCss || {}` — breaks load order / pure-admin adoption');
    }
    for (const m of l.matchAll(/window\.(?!pureCss\b)([A-Za-z_$][\w$]*)\s*=(?!=)/g)) {
      add('warn', 'J4', file, line, `global window.${m[1]} — hang it off window.pureCss instead`);
    }
    // J5 — stray logging (the debug channel is pureCss.debug)
    if (/console\.(log|info|debug)\(/.test(l) && !/console\.log\.apply/.test(l)) add('warn', 'J5', file, line, 'console logging — route through pureCss.debug');
  });
}

// ============================================================ LINE RULES — stale names
const STALE = [
  [/navbar-collapse\.js/, 'navbar-collapse.js was folded into fit.js (data-pc-fit-nav)'],
  [/\.pure-g\b|\.pure-u-/, 'legacy Pure grid — use .pc-row / .pc-col-*'],
  [/\.pa-(row|col)\b|\.pa-col-/, 'grid classes are .pc-row / .pc-col-* in pure-css'],
];
for (const file of changedFiles.filter((f) => /\.(scss|js|ts|md|html)$/.test(f) && f !== 'CHANGELOG.md' && !/^(\.claude|scripts)\//.test(f) && existsSync(join(ROOT, f)))) {
  read(file).split('\n').forEach((l, i) => {
    if (!isChanged(file, i + 1)) return;
    for (const [re, why] of STALE) if (re.test(l)) add('warn', 'X1', file, i + 1, `stale reference — ${why}`);
  });
}

// ============================================================ REPO RULES
const pkg = JSON.parse(read('package.json'));

// R1 — dist/ is committed: it must equal a fresh compile of src/
const entries = readdirSync(join(ROOT, 'src/scss')).filter((f) => f.endsWith('.scss') && !f.startsWith('_')).map((f) => f.slice(0, -5));
{
  const stale = [];
  for (const e of entries) {
    const out = `${DIST}/${e}.css`;
    try {
      const css = sass.compile(join(ROOT, 'src/scss', `${e}.scss`), { silenceDeprecations: ['import'], logger: sass.Logger.silent }).css + '\n';
      if (!existsSync(join(ROOT, out)) || read(out).replace(/\r\n/g, '\n') !== css) stale.push(out);
    } catch (err) {
      add('error', 'R1', `src/scss/${e}.scss`, 0, `does not compile: ${err.message.split('\n')[0]}`);
    }
  }
  if (stale.length) add('error', 'R1', DIST, 0, `stale vs src — run \`npm run build\` and commit: ${stale.join(', ')}`);
  else ok.push(`R1 dist/ matches a fresh compile (${entries.length} entries)`);
}

// R2 — every entry point is wired: build:<x> script, in `build`, exported, documented
{
  const doc = read('CLAUDE.md');
  for (const e of entries) {
    const where = `src/scss/${e}.scss`;
    if (!pkg.scripts[`build:${e === 'pure-css' ? 'bundle' : e}`]) add('error', 'R2', where, 0, `no build:${e} script in package.json`);
    else if (!pkg.scripts.build.includes(`build:${e === 'pure-css' ? 'bundle' : e}`)) add('error', 'R2', where, 0, `build:${e} is not part of \`npm run build\``);
    if (e !== 'pure-css' && !pkg.exports[`./${e}`]) add('warn', 'R2', where, 0, `no "./${e}" export in package.json`);
    if (!doc.includes(`\`${e}.scss\``)) add('warn', 'R2', where, 0, 'entry point missing from the CLAUDE.md entry-point table');
  }
}

// R3 — orphans: partials nothing loads; JS engines nobody documents
{
  const scss = walk('src/scss').filter((f) => f.endsWith('.scss'));
  const all = scss.map(read).join('\n');
  for (const f of scss.filter((f) => basename(f).startsWith('_') && basename(f) !== '_index.scss')) {
    const name = basename(f, '.scss').slice(1);
    if (!new RegExp(`@(use|forward|import)\\s+['"][^'"]*\\b_?${name}['"]`).test(all)) add('warn', 'R3', f, 0, 'partial is never @use/@forward/@import-ed — dead file or missing wiring');
  }
  const doc = read('CLAUDE.md') + read('README.md');
  for (const f of walk('src/js').filter((f) => f.endsWith('.js') && !isVendor(f))) {
    if (!doc.includes(basename(f))) add('warn', 'R3', f, 0, 'JS engine not mentioned in CLAUDE.md / README.md (runtime section)');
  }
}

// R4 — --base-* contract: token NAMES match base-css-variables (check-base-parity)
// R5 — --base-* contract: VALUES — fallbacks in the compiled CSS match the contract defaults
{
  const p = spawnSync(process.execPath, [join(ROOT, 'scripts/check-base-parity.mjs')], { cwd: ROOT, encoding: 'utf8' });
  const outp = (p.stdout + p.stderr).trim();
  if (p.status !== 0) add('error', 'R4', 'src/scss/variables/_base.scss', 0, `--base-* name drift vs base-css-variables:\n${outp.replace(/^/gm, '        ')}`);
  else if (/Skipping/.test(outp)) add('warn', 'R4', 'scripts/check-base-parity.mjs', 0, 'base-css-variables not found — name parity NOT checked');
  else ok.push(`R4 ${outp.split('\n')[0].replace(/^✓ /, '')}`);

  const checker = [
    process.env.BASE_CSS_VARS && join(dirname(process.env.BASE_CSS_VARS), 'bin/check-contract.mjs'),
    resolve(ROOT, '../base-css-variables/bin/check-contract.mjs'),
    resolve(ROOT, 'node_modules/@keenmate/base-css-variables/bin/check-contract.mjs'),
  ].filter(Boolean).find(existsSync);
  if (!checker) {
    add('warn', 'R5', 'dist/css', 0, 'base-contract-check not found (../base-css-variables) — fallback values NOT checked');
  } else {
    // Compiled CSS, not src: the checker can't evaluate #{$…} interpolation.
    const targets = distFiles.filter((f) => f !== 'base.css').map((f) => `${DIST}/${f}`);
    const r = spawnSync(process.execPath, [checker, ...targets, '--json'], { cwd: ROOT, encoding: 'utf8' });
    let res = null; try { res = JSON.parse(r.stdout); } catch { /* fallthrough */ }
    if (!res) add('error', 'R5', 'dist/css', 0, `base-contract-check failed: ${(r.stderr || r.stdout).trim().split('\n')[0]}`);
    else {
      for (const f of res.findings) add('error', 'R5', f.file ?? '?', f.line ?? 0, `${f.rule} ${f.message ?? f.token ?? ''}`.trim());
      if (!res.findings.length) ok.push(`R5 base-contract-check: ${res.reads} --base-* reads match contract defaults (${rel(checker)})`);
    }
  }
}

// R10 — web-components-core ports reviewed against core HEAD (check-core-sync, scripts/core-sync.json)
{
  const p = spawnSync(process.execPath, [join(ROOT, 'scripts/check-core-sync.mjs')], { cwd: ROOT, encoding: 'utf8' });
  const outp = (p.stdout + p.stderr).trim();
  const flagged = outp.split('\n').filter((l) => /^CHECK /.test(l)).map((l) => l.replace(/^CHECK /, '').replace(/ — .*$/, ''));
  if (p.status === 2) add('warn', 'R10', 'scripts/core-sync.json', 0, 'web-components-core not found — the ports were NOT checked');
  else if (p.status !== 0) add('error', 'R10', 'scripts/core-sync.json', 0, `core changed since the port was reviewed: ${flagged.join('; ')} — run \`npm run check:core-sync\`, port or review, bump the baseline (docs/CORE-SYNC.md)`);
  else ok.push(`R10 ${outp.split('\n')[0]} — every port reviewed`);
}

// R6 — catalog (components.json / COMPONENTS.md) regenerated
{
  const r = spawnSync(process.execPath, [join(ROOT, 'scripts/build-catalog.mjs'), '--check'], { cwd: ROOT, encoding: 'utf8' });
  if (r.status !== 0) add('error', 'R6', 'components.json', 0, (r.stderr || r.stdout).trim());
  else ok.push('R6 catalog up to date');
}

// R7 — CHANGELOG / version state relative to the last release
{
  const cl = read('CHANGELOG.md');
  const heads = [...cl.matchAll(/^## \[([^\]]+)\][^\n]*$/gm)].map((m) => ({ v: m[1], line: m[0], published: /\[PUBLISHED\]/.test(m[0]) }));
  const baseV = BASE.replace(/^v/, '');
  const top = heads[0];
  if (!top) add('error', 'R7', 'CHANGELOG.md', 0, 'no ## [X.Y.Z] headings');
  else {
    if (top.published) add('error', 'R7', 'CHANGELOG.md', 0, `top section ${top.v} is already [PUBLISHED] — open a WIP section for the changes since ${BASE}`);
    if (top.v !== pkg.version) add('error', 'R7', 'CHANGELOG.md', 0, `top section is ${top.v} but package.json is ${pkg.version}`);
    if (pkg.version === baseV) add('error', 'R7', 'package.json', 0, `version ${pkg.version} equals the last published tag ${BASE} — bump it`);
    const prev = heads.find((h) => h.v === baseV);
    if (prev && !prev.published) add('warn', 'R7', 'CHANGELOG.md', 0, `${baseV} was published (tag ${BASE}) but its heading lacks [PUBLISHED]`);
    if (!prev && /^\d/.test(baseV)) add('warn', 'R7', 'CHANGELOG.md', 0, `no section for the last published version ${baseV}`);
  }
  const src = touched(/^src\//);
  if (src.length && !changed.has('CHANGELOG.md')) add('error', 'R7', 'CHANGELOG.md', 0, `${src.length} src file(s) changed since ${BASE} but CHANGELOG.md was not touched`);
}

// R8 — behaviour changes come with e2e coverage
if (touched(/^src\/js\//).length && !touched(/^e2e\//).length) {
  add('warn', 'R8', 'e2e/', 0, `src/js changed since ${BASE} (${touched(/^src\/js\//).join(', ')}) but no e2e spec was added/changed`);
}

// R9 — duplicates introduced in the compiled bundle (same selector+context, same property, separate rules)
{
  const bundle = `${DIST}/pure-css.css`;
  let before = '';
  try { before = git('show', `${BASE}:${bundle}`); } catch { /* bundle didn't exist at base */ }
  const now = duplicateDecls(read(bundle));
  const then = duplicateDecls(before);
  const fresh = [...now].filter(([k]) => !then.has(k));
  for (const [k, how] of fresh.slice(0, 40)) add('warn', 'R9', bundle, 0, `duplicate declaration, ${how}: ${k}`);
  if (fresh.length > 40) add('warn', 'R9', bundle, 0, `…and ${fresh.length - 40} more`);
  if (!fresh.length) ok.push(`R9 no new duplicate declarations in ${bundle} (${now.size} pre-existing)`);
}

// ---------------------------------------------------------------- report
const inScope = (f) => f.repo || isChanged(f.file, f.line);
const shown = findings.filter((f) => ALL || inScope(f));
const errors = shown.filter((f) => f.level === 'error' && inScope(f));
const warns = shown.filter((f) => f.level === 'warn' && inScope(f));
const legacy = shown.filter((f) => !inScope(f));

console.log(`pure-css conventions — ${BASE}..working tree · ${commits.length} commit(s) · ${changedFiles.length} file(s) changed\n`);
const RULES = {
  S1: 'class naming', S2: 'custom-property naming', S3: 'var() resolution / --base-* fallback', S4: 'hardcoded colour',
  S5: '!important', J1: 'data attributes', J2: 'runtime classes', J3: 'event names', J4: 'globals', J5: 'logging',
  X1: 'stale references', R1: 'dist freshness', R2: 'entry-point wiring', R3: 'orphans / undocumented',
  R4: '--base-* name parity', R5: '--base-* value parity', R6: 'catalog freshness', R7: 'CHANGELOG / version',
  R8: 'e2e coverage', R9: 'duplicate declarations', R10: 'web-components-core ports',
};
const print = (title, list) => {
  if (!list.length) return;
  console.log(title);
  for (const rule of Object.keys(RULES)) {
    const g = list.filter((f) => f.rule === rule);
    if (!g.length) continue;
    console.log(`  ${rule} ${RULES[rule]}`);
    for (const f of g) console.log(`    ${f.level === 'error' ? '✗' : '⚠'} ${f.file}${f.line ? `:${f.line}` : ''}  ${f.msg}`);
  }
  console.log('');
};
print(`ERRORS (${errors.length})`, errors);
print(`WARNINGS (${warns.length})`, warns);
if (ALL) print(`PRE-EXISTING on unchanged lines (${legacy.length}, informational)`, legacy);
if (!QUIET && ok.length) console.log(ok.map((o) => `  ✓ ${o}`).join('\n') + '\n');
console.log(errors.length ? `✗ ${errors.length} error(s), ${warns.length} warning(s)` : `✓ no errors · ${warns.length} warning(s) to review`);
process.exit(errors.length ? 1 : 0);
