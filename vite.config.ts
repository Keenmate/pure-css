import { defineConfig, type Plugin } from 'vite';
import { createReadStream, statSync } from 'node:fs';
import { resolve, sep } from 'node:path';

/**
 * Vite dev server for pure-css.
 *
 * Vite is used purely as a static dev server so the Playwright e2e suite (e2e/)
 * and the showcase site (demo/) can be served over http. Both link the
 * *committed* build output at /dist/css/*.css, so the tests exercise the real
 * published artifacts rather than a recompile. The JS runtime (src/js/) is
 * served as-is too (it ships as source).
 *
 *   npm run dev   # serve on :15200 — open /demo/index.html or /test/*.html
 *
 * Nothing here is part of the published package (see the `files` whitelist in
 * package.json); demo/, test/ and e2e/ are dev-only.
 */

// /dist/* straight from disk, never cached. Vite's own CSS pipeline caches the
// transformed file and its watcher can miss sass rewriting dist/ (seen on
// Windows), so after `npm run build` a running server kept serving the OLD
// bundle and the e2e suite passed against it. This serves the exact bytes on disk.
function freshDist(): Plugin {
    const root = resolve('dist');
    return {
        name: 'pure-css-fresh-dist',
        configureServer(server) {
            server.middlewares.use((req, res, next) => {
                const url = decodeURIComponent((req.url || '').split('?')[0]);
                if (!url.startsWith('/dist/')) return next();
                const file = resolve('.' + url);
                if (!file.startsWith(root + sep)) return next();
                try { if (!statSync(file).isFile()) return next(); } catch { return next(); }
                res.setHeader('Content-Type', file.endsWith('.css') ? 'text/css; charset=utf-8' : 'application/octet-stream');
                res.setHeader('Cache-Control', 'no-store');
                createReadStream(file).pipe(res);
            });
        }
    };
}

export default defineConfig({
    root: '.',
    plugins: [freshDist()],
    server: {
        port: 15200,
        strictPort: true
    }
});
