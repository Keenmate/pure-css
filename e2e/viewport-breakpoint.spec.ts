import { test, expect } from './fixtures';

/**
 * pureCss.viewport.breakpoint — the layout bucket by window width ('mobile' <= 768,
 * 'tablet' <= 1024, 'desktop'), the same lines as the CSS @media rules and the same
 * meaning as web-components-core's env.breakpoint. 'viewport:breakpoint' fires only
 * when the bucket flips. The sidebar drawer closes on a real mobile crossing only.
 */

const BREAKPOINT = () => (window as any).pureCss.viewport.breakpoint;

test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.goto('/demo/index.html');
    await page.addScriptTag({ url: '/src/js/pure-css.js' });
    await page.evaluate(() => {
        (window as any).flips = [];
        (window as any).pureCss.events.on('viewport:breakpoint', (vp: any) => (window as any).flips.push(vp.breakpoint));
    });
});

// Resize and wait for the rAF-coalesced measurement to land.
const resize = async (page, width: number) => {
    await page.setViewportSize({ width, height: 800 });
    await page.waitForFunction((w) => (window as any).pureCss.viewport.width === w, width);
};

test('buckets follow the CSS lines: <=768 mobile, <=1024 tablet, else desktop', async ({ page }) => {
    expect(await page.evaluate(BREAKPOINT)).toBe('desktop');
    for (const [w, bp] of [[1025, 'desktop'], [1024, 'tablet'], [769, 'tablet'], [768, 'mobile'], [400, 'mobile']] as const) {
        await resize(page, w);
        expect(await page.evaluate(BREAKPOINT), `${w}px`).toBe(bp);
    }
});

test('viewport:breakpoint fires only when the bucket flips', async ({ page }) => {
    await resize(page, 1100);
    await resize(page, 900);
    await resize(page, 850);
    await resize(page, 780);
    await resize(page, 700);
    await resize(page, 650);
    expect(await page.evaluate(() => (window as any).flips)).toEqual(['tablet', 'mobile']);
});

test('the sidebar drawer closes on a mobile crossing, not on resizes inside mobile', async ({ page }) => {
    await page.evaluate(() => {
        document.body.insertAdjacentHTML('afterbegin',
            '<button class="pc-navbar__burger">menu</button><aside class="pc-layout__sidebar">nav</aside>');
    });
    await page.addScriptTag({ url: '/src/js/sidebar-drawer.js' });
    await resize(page, 700);
    const drawer = () => page.evaluate(() => (window as any).pureCss.components.sidebarDrawer.isOpen());

    await page.evaluate(() => (window as any).pureCss.components.sidebarDrawer.open());
    expect(await drawer()).toBe(true);

    await resize(page, 600); // e.g. the soft keyboard — still mobile
    expect(await drawer()).toBe(true);

    await resize(page, 900); // crossed into tablet
    expect(await drawer()).toBe(false);
});

// pureCss.device.class: a touch-primary device's short side is min(viewport width,
// the SCREEN's short side), so a soft keyboard shrinking the viewport height can't
// turn a landscape tablet into a phone (core classifyDevice, review V-05).
test('device.class: a soft keyboard (short viewport) keeps a landscape tablet a tablet', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({
        viewport: { width: 1024, height: 360 },          // keyboard open: viewport height < 600
        screen: { width: 1024, height: 768 },
        hasTouch: true, isMobile: true, baseURL
    });
    const page = await ctx.newPage();
    await page.goto('/demo/index.html');
    await page.addScriptTag({ url: '/src/js/pure-css.js' });
    const r = await page.evaluate(() => ({
        touch: (window as any).pureCss.device.isTouchPrimary,
        cls: (window as any).pureCss.device.class
    }));
    await ctx.close();
    expect(r).toEqual({ touch: true, cls: 'tablet' });
});
