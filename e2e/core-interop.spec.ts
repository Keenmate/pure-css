import { test, expect } from './fixtures';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * pure-css against the REAL @keenmate/web-components-core code, not a simulation.
 *
 * The two share page-wide contracts without importing each other:
 *   - the scroll lock: globalThis[Symbol.for('km-scroll-lock')] = { count, saved };
 *   - "one open at a time": the km-overlay-activate document event (+ ALL_GROUPS).
 * This bundles core's own src/overlay/scroll-lock.ts + active-overlay.ts from the
 * sibling checkout (../web-components-core) with esbuild at test time and runs
 * both libraries in one page. If core changes either contract, this fails here.
 *
 * Skips (with the reason) when the sibling checkout or esbuild is missing, so the
 * suite still runs on a machine with pure-css only. Then the contract is NOT verified.
 */

const CORE = resolve(__dirname, '../../web-components-core/src/overlay');
let coreBundle = '';
let skipReason = '';

test.beforeAll(async () => {
    if (!existsSync(resolve(CORE, 'scroll-lock.ts')) || !existsSync(resolve(CORE, 'active-overlay.ts'))) {
        skipReason = `../web-components-core not found (${CORE}): core interop NOT verified`;
        return;
    }
    let esbuild: typeof import('esbuild');
    try { esbuild = await import('esbuild'); } catch {
        skipReason = 'esbuild not installed (comes with vite): core interop NOT verified';
        return;
    }
    const out = await esbuild.build({
        stdin: {
            contents:
                "export { lockBodyScroll } from './scroll-lock.ts';\n" +
                "export { registerOverlay, dismissAllOverlays, notifyOverlayActivated } from './active-overlay.ts';\n",
            resolveDir: CORE,
            loader: 'ts'
        },
        bundle: true,
        format: 'iife',
        globalName: '__core',
        write: false,
        logLevel: 'silent'
    });
    coreBundle = out.outputFiles[0].text;
});

test.beforeEach(async ({ page }) => {
    test.skip(!!skipReason, skipReason);
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto('/demo/index.html');
    await page.addScriptTag({ url: '/src/js/pure-css.js' });
    await page.addScriptTag({ content: coreBundle });
    await page.evaluate(() => { document.body.style.minHeight = '4000px'; window.scrollTo(0, 1200); });
});

const lockState = (page) => page.evaluate(() => ({
    pos: document.body.style.position,
    y: Math.round(scrollY),
    count: (globalThis as any)[Symbol.for('km-scroll-lock')].count
}));

// Each step: 'pc' / 'core' take a lock, '-pc' / '-core' release it.
const run = (page, step: string) => page.evaluate((st) => {
    const w = window as any;
    w.__rel = w.__rel || {};
    if (st === 'pc') w.__rel.pc = w.pureCss.overlay.lockBodyScroll();
    else if (st === 'core') w.__rel.core = w.__core.lockBodyScroll();
    else w.__rel[st.slice(1)]();
}, step);

for (const steps of [
    ['pc', 'core', '-pc', '-core'],
    ['pc', 'core', '-core', '-pc'],
    ['core', 'pc', '-core', '-pc'],
    ['core', 'pc', '-pc', '-core']
]) {
    test(`one scroll lock: ${steps.join(' → ')}`, async ({ page }) => {
        await run(page, steps[0]);
        await run(page, steps[1]);
        expect(await lockState(page)).toMatchObject({ pos: 'fixed', count: 2 });
        await run(page, steps[2]);
        // The other side still holds it: the page stays pinned.
        expect(await lockState(page)).toMatchObject({ pos: 'fixed', count: 1 });
        await run(page, steps[3]);
        expect(await lockState(page)).toEqual({ pos: '', y: 1200, count: 0 });
    });
}

test('pureCss.overlay.isScrollLocked() sees a lock core holds', async ({ page }) => {
    await run(page, 'core');
    expect(await page.evaluate(() => (window as any).pureCss.overlay.isScrollLocked())).toBe(true);
    await run(page, '-core');
    expect(await page.evaluate(() => (window as any).pureCss.overlay.isScrollLocked())).toBe(false);
});

test('a pure-css menu and a core overlay close each other (default group)', async ({ page }) => {
    const r = await page.evaluate(() => {
        const w = window as any;
        const menu = document.createElement('div');
        document.body.appendChild(menu);
        let coreOpen = true;
        const h = w.__core.registerOverlay(() => { coreOpen = false; });
        h.activate();
        w.pureCss.overlay.open(menu, { group: 'menu' });
        const coreClosed = !coreOpen;
        coreOpen = true;
        h.activate();
        return { coreClosed, menuClosed: !w.pureCss.overlay.isOpen(menu) };
    });
    expect(r).toEqual({ coreClosed: true, menuClosed: true });
});

test('a pure-css panel opening closes a core overlay; core overlays in another group stay', async ({ page }) => {
    const r = await page.evaluate(() => {
        const w = window as any;
        const panel = document.createElement('div');
        document.body.appendChild(panel);
        const closed: string[] = [];
        w.__core.registerOverlay(() => closed.push('default')).activate();
        w.__core.registerOverlay(() => closed.push('toolbar'), 'toolbar');
        w.pureCss.overlay.open(panel, {});
        return closed;
    });
    expect(r).toEqual(['default']);
});

test("core's dismissAllOverlays() (ALL_GROUPS) closes pure-css menus", async ({ page }) => {
    const closed = await page.evaluate(() => {
        const w = window as any;
        const menu = document.createElement('div');
        document.body.appendChild(menu);
        w.pureCss.overlay.open(menu, { group: 'menu' });
        w.__core.dismissAllOverlays();
        return !w.pureCss.overlay.isOpen(menu);
    });
    expect(closed).toBe(true);
});
