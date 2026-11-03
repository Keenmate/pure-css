import { test, expect } from './fixtures';

/**
 * pureCss.position.anchor(), the port of @keenmate/web-components-core's
 * src/positioning/anchor.ts (+ containing-block.ts), in a real browser with the
 * vendored Floating UI. Core tests the same options with Floating UI mocked; these
 * check the port actually places things. Each test builds a reference box and a
 * floating box on an otherwise empty page.
 */

test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto('/demo/index.html');
    await page.evaluate(() => {
        document.body.innerHTML = '';
        document.body.style.margin = '0';
        document.documentElement.style.scrollBehavior = 'auto';
    });
    await page.addScriptTag({ url: '/src/js/vendor/floating-ui.min.js' });
    await page.addScriptTag({ url: '/src/js/pure-css.js' });
    await page.addScriptTag({ url: '/src/js/position.js' });
});

type Box = { x: number; y: number; w: number; h: number };

// Reference at `ref` (fixed, viewport px), floating `size`, both on <body> unless
// `host` CSS is given (then both live in a positioned host with that style).
const setup = (page, ref: Box, size: { w: number; h: number }, host?: string) =>
    page.evaluate(([ref, size, host]) => {
        const parent = host ? document.createElement('div') : document.body;
        if (host) {
            parent.id = 'host';
            parent.setAttribute('style', host as string);
            document.body.appendChild(parent);
        }
        const r = document.createElement('div');
        r.id = 'ref';
        r.setAttribute('style', `position:fixed;left:${(ref as Box).x}px;top:${(ref as Box).y}px;width:${(ref as Box).w}px;height:${(ref as Box).h}px;background:#ccc`);
        const f = document.createElement('div');
        f.id = 'float';
        f.setAttribute('style', `width:${(size as any).w}px;height:${(size as any).h}px;background:#88f;box-sizing:border-box`);
        parent.appendChild(r);
        parent.appendChild(f);
    }, [ref, size, host ?? null] as const);

const anchor = (page, opts: Record<string, unknown> = {}) =>
    page.evaluate((o) => {
        const w = window as any;
        w.__placed = [];
        w.__drift = null;
        w.__h = w.pureCss.position.anchor(document.getElementById('float'), document.getElementById('ref'),
            Object.assign({ placedCallback: (p: string) => w.__placed.push(p), driftCallback: (r: unknown) => { w.__drift = r; } }, o));
    }, opts);

const rect = (page, id = 'float') => page.evaluate((id) => {
    const r = document.getElementById(id)!.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom) };
}, id);

test('defaults: bottom-start, 4px offset, fixed strategy', async ({ page }) => {
    await setup(page, { x: 100, y: 100, w: 80, h: 30 }, { w: 150, h: 60 });
    await anchor(page);
    await expect.poll(() => rect(page)).toMatchObject({ x: 100, y: 134 });
    expect(await page.evaluate(() => document.getElementById('float')!.style.position)).toBe('fixed');
    expect(await page.evaluate(() => (window as any).__placed[0])).toBe('bottom-start');
});

test('offset object: mainAxis gap + crossAxis shift', async ({ page }) => {
    await setup(page, { x: 100, y: 100, w: 80, h: 30 }, { w: 150, h: 60 });
    await anchor(page, { offset: { mainAxis: 10, crossAxis: 20 } });
    await expect.poll(() => rect(page)).toMatchObject({ x: 120, y: 140 });
});

test('flips to the opposite side when there is no room, shift keeps it in view', async ({ page }) => {
    // Near the bottom-right corner: no room below, and a wide panel would overflow the right edge.
    await setup(page, { x: 900, y: 640, w: 80, h: 30 }, { w: 300, h: 100 });
    await anchor(page);
    // Side flips to top; Floating UI's flip also flips the alignment (-end) when -start overflows.
    await expect.poll(() => page.evaluate(() => (window as any).__placed.at(-1))).toBe('top-end');
    const r = await rect(page);
    expect(r.bottom).toBe(636);           // 4px above the reference
    expect(r.right).toBeLessThanOrEqual(1000 - 8);   // shift padding 8
});

test('shouldFlip: false keeps the placement even when it overflows', async ({ page }) => {
    await setup(page, { x: 100, y: 640, w: 80, h: 30 }, { w: 150, h: 100 });
    await anchor(page, { shouldFlip: false });
    await expect.poll(() => rect(page)).toMatchObject({ y: 674 });
});

test("matchWidth: 'exact' pins the reference width, 'min' only floors it", async ({ page }) => {
    await setup(page, { x: 100, y: 100, w: 240, h: 30 }, { w: 150, h: 60 });
    await page.evaluate(() => { document.getElementById('float')!.style.width = ''; document.getElementById('float')!.textContent = 'x'; });
    await anchor(page, { matchWidth: 'exact' });
    await expect.poll(() => page.evaluate(() => document.getElementById('float')!.style.width)).toBe('240px');
    await page.evaluate(() => { (window as any).__h.destroy(); document.getElementById('float')!.style.width = ''; });
    await anchor(page, { matchWidth: 'min' });
    await expect.poll(() => page.evaluate(() => document.getElementById('float')!.style.minWidth)).toBe('240px');
});

test('maxHeight caps the panel to the space left on its side', async ({ page }) => {
    await setup(page, { x: 100, y: 400, w: 80, h: 30 }, { w: 150, h: 1000 });
    await anchor(page, { shouldFlip: false, maxHeight: true });
    // Below the reference: 700 - (430 + 4) = 266px available.
    await expect.poll(() => page.evaluate(() => document.getElementById('float')!.style.maxHeight)).toBe('266px');
});

test("lockPlacement: 'freeze' flips once, then stays put when room returns", async ({ page }) => {
    await setup(page, { x: 100, y: 640, w: 80, h: 30 }, { w: 150, h: 100 });
    await anchor(page, { lockPlacement: 'freeze' });
    await expect.poll(() => page.evaluate(() => (window as any).__placed.at(-1))).toBe('top-start');
    // Move the reference to the top: there is room below now, but the placement is frozen.
    await page.evaluate(() => { document.getElementById('ref')!.style.top = '100px'; (window as any).__h.update(); });
    await expect.poll(() => rect(page)).toMatchObject({ bottom: 96 });
    expect(await page.evaluate(() => (window as any).__placed.at(-1))).toBe('top-start');
});

test('autoUpdate follows the reference; destroy() stops it', async ({ page }) => {
    await setup(page, { x: 100, y: 100, w: 80, h: 30 }, { w: 150, h: 60 });
    await anchor(page);
    await expect.poll(() => rect(page)).toMatchObject({ x: 100 });
    await page.evaluate(() => { document.getElementById('ref')!.style.width = '120px'; document.getElementById('ref')!.style.left = '300px'; });
    await expect.poll(() => rect(page)).toMatchObject({ x: 300 });
    await page.evaluate(() => (window as any).__h.destroy());
    await page.evaluate(() => { document.getElementById('ref')!.style.width = '100px'; document.getElementById('ref')!.style.left = '500px'; });
    await page.waitForTimeout(200);
    expect((await rect(page)).x).toBe(300);
});

test('arrow: positioned on the side facing the reference', async ({ page }) => {
    await setup(page, { x: 200, y: 100, w: 80, h: 30 }, { w: 150, h: 60 });
    await page.evaluate(() => {
        const a = document.createElement('div');
        a.id = 'arrow';
        a.setAttribute('style', 'position:absolute;width:10px;height:10px;background:red');
        const f = document.getElementById('float')!;
        f.style.position = 'fixed';
        f.appendChild(a);
    });
    await page.evaluate(() => {
        const w = window as any;
        w.__h = w.pureCss.position.anchor(document.getElementById('float'), document.getElementById('ref'),
            { placement: 'bottom', arrow: { element: document.getElementById('arrow') } });
    });
    // bottom placement → the arrow sits on the floating element's TOP edge, half outside.
    await expect.poll(() => page.evaluate(() => document.getElementById('arrow')!.style.top)).toBe('-5px');
    const a = await rect(page, 'arrow');
    const ref = await rect(page, 'ref');
    expect(Math.abs((a.x + a.w / 2) - (ref.x + ref.w / 2))).toBeLessThanOrEqual(1);   // centred on the reference
});

test('inheritThemeFrom copies the nearest data-theme onto the floating element', async ({ page }) => {
    await setup(page, { x: 100, y: 100, w: 80, h: 30 }, { w: 150, h: 60 });
    await page.evaluate(() => {
        const wrap = document.createElement('div');
        wrap.setAttribute('data-theme', 'dark');
        const ref = document.getElementById('ref')!;
        ref.parentNode!.insertBefore(wrap, ref);
        wrap.appendChild(ref);
    });
    await anchor(page, { inheritThemeFrom: await page.evaluateHandle(() => document.getElementById('ref')) as any });
    expect(await page.evaluate(() => document.getElementById('float')!.getAttribute('data-theme'))).toBe('dark');
});

test('a transformed ancestor: shouldUseFixedContainingBlock still lands the panel on target', async ({ page }) => {
    // The host's transform makes it the containing block for position:fixed children.
    await setup(page, { x: 50, y: 40, w: 80, h: 30 }, { w: 150, h: 60 },
        'position:absolute;left:200px;top:150px;width:500px;height:400px;transform:translateZ(0)');
    await anchor(page, { shouldUseFixedContainingBlock: true });
    // The reference is fixed inside the host, so it sits at host + (50, 40) = (250, 190).
    await expect.poll(() => rect(page)).toMatchObject({ x: 250, y: 224 });
    expect(await page.evaluate(() => (window as any).__drift)).toBeNull();
    expect(await page.evaluate(() => (window as any).pureCss.position.getFixedPositionOffsetParent(document.getElementById('float')).id)).toBe('host');
});

test('contain: paint (a containing block the heuristic ignores) → driftCallback names the culprit', async ({ page }) => {
    await setup(page, { x: 50, y: 40, w: 80, h: 30 }, { w: 150, h: 60 },
        'position:absolute;left:200px;top:150px;width:500px;height:400px;contain:paint');
    await anchor(page, { shouldUseFixedContainingBlock: true });
    await expect.poll(() => page.evaluate(() => (window as any).__drift && (window as any).__drift.culpritDescription)).toBe('<div#host>');
    const drift = await page.evaluate(() => (window as any).__drift);
    expect(drift).toMatchObject({ driftX: 200, driftY: 150, culpritCss: expect.stringContaining('contain: paint') });
});
