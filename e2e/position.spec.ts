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
            Object.assign({ onPlaced: (p: string) => w.__placed.push(p), onDrift: (r: unknown) => { w.__drift = r; } }, o));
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


// contain: paint | layout | strict | content and content-visibility: auto trap fixed
// descendants in every engine (core D-23), so the fixed-CB sugar now finds them.
for (const css of ['contain:paint', 'contain:layout', 'content-visibility:auto']) {
    test(`${css} counts as a fixed containing block: the panel lands on target`, async ({ page }) => {
        await setup(page, { x: 50, y: 40, w: 80, h: 30 }, { w: 150, h: 60 },
            `position:absolute;left:200px;top:150px;width:500px;height:400px;${css}`);
        await anchor(page, { shouldUseFixedContainingBlock: true });
        await expect.poll(() => rect(page)).toMatchObject({ x: 250, y: 224 });
        expect(await page.evaluate(() => (window as any).__drift)).toBeNull();
        expect(await page.evaluate(() => (window as any).pureCss.position.getFixedPositionOffsetParent(document.getElementById('float')).id)).toBe('host');
    });
}

test('container-type is NOT a fixed containing block', async ({ page }) => {
    await setup(page, { x: 50, y: 40, w: 80, h: 30 }, { w: 150, h: 60 },
        'position:absolute;left:200px;top:150px;width:500px;height:400px;container-type:inline-size');
    expect(await page.evaluate(() => (window as any).pureCss.position.getFixedPositionOffsetParent(document.getElementById('float')) === window)).toBe(true);
});

test('a platform that misses the containing block → onDrift names the culprit (searched from the panel)', async ({ page }) => {
    await setup(page, { x: 50, y: 40, w: 80, h: 30 }, { w: 150, h: 60 },
        'position:absolute;left:200px;top:150px;width:500px;height:400px;transform:translateZ(0);border:5px solid #000');
    await page.evaluate(() => {
        const w = window as any;
        w.__drift = null;
        // A platform that says "viewport" although the host's transform is the containing block.
        const platform = Object.assign({}, w.FloatingUIDOM.platform, { getOffsetParent: () => window });
        w.__h = w.pureCss.position.anchor(document.getElementById('float'), document.getElementById('ref'),
            { platform, onDrift: (r: unknown) => { w.__drift = r; } });
    });
    await expect.poll(() => page.evaluate(() => (window as any).__drift && (window as any).__drift.culpritDescription)).toBe('<div#host>');
    const drift = await page.evaluate(() => (window as any).__drift);
    // The padding-box origin: host (200, 150) + its 5px border.
    expect(drift).toMatchObject({ driftX: 205, driftY: 155, culpritCss: expect.stringMatching(/^transform: /) });
});

test("Floating UI's own frame: a transformed ancestor without the sugar is no drift", async ({ page }) => {
    await setup(page, { x: 50, y: 40, w: 80, h: 30 }, { w: 150, h: 60 },
        'position:absolute;left:200px;top:150px;width:500px;height:400px;transform:translateZ(0)');
    await anchor(page);
    await expect.poll(() => rect(page)).toMatchObject({ x: 250, y: 224 });
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => (window as any).__drift)).toBeNull();
});

test("onDrift is a fixed-strategy diagnosis: strategy 'absolute' never reports", async ({ page }) => {
    await setup(page, { x: 50, y: 40, w: 80, h: 30 }, { w: 150, h: 60 },
        'position:absolute;left:200px;top:150px;width:500px;height:400px;transform:translateZ(0)');
    await page.evaluate(() => {
        const w = window as any;
        w.__drift = null;
        w.__placed = [];
        const platform = Object.assign({}, w.FloatingUIDOM.platform, { getOffsetParent: () => window });
        w.__h = w.pureCss.position.anchor(document.getElementById('float'), document.getElementById('ref'),
            { strategy: 'absolute', platform, onPlaced: (p: string) => w.__placed.push(p), onDrift: (r: unknown) => { w.__drift = r; } });
    });
    await expect.poll(() => page.evaluate(() => (window as any).__placed.length)).toBeGreaterThan(0);
    expect(await page.evaluate(() => (window as any).__drift)).toBeNull();
});

test('a callback that throws is logged; the other callbacks still run', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await setup(page, { x: 100, y: 100, w: 80, h: 30 }, { w: 150, h: 60 });
    await page.evaluate(() => {
        const w = window as any;
        w.__computed = null;
        w.__h = w.pureCss.position.anchor(document.getElementById('float'), document.getElementById('ref'), {
            onPlaced: () => { throw new Error('boom'); },
            onComputed: (d: unknown) => { w.__computed = d; }
        });
    });
    await expect.poll(() => page.evaluate(() => (window as any).__computed)).toMatchObject({ x: 100, y: 134, placement: 'bottom-start' });
    expect(errors.some((e) => e.includes('anchor placedCallback threw'))).toBe(true);
});

test('arrow on a side placement uses half its WIDTH, on top / bottom half its HEIGHT', async ({ page }) => {
    await setup(page, { x: 300, y: 300, w: 80, h: 30 }, { w: 150, h: 60 });
    await page.evaluate(() => {
        const a = document.createElement('div');
        a.id = 'arrow';
        a.setAttribute('style', 'position:absolute;width:16px;height:8px');
        document.getElementById('float')!.appendChild(a);
        const w = window as any;
        w.__h = w.pureCss.position.anchor(document.getElementById('float'), document.getElementById('ref'),
            { placement: 'bottom', arrow: { element: a } });
    });
    await expect.poll(() => page.evaluate(() => document.getElementById('arrow')!.style.top)).toBe('-4px');
    await page.evaluate(() => {
        const w = window as any;
        w.__h.destroy();
        w.__h = w.pureCss.position.anchor(document.getElementById('float'), document.getElementById('ref'),
            { placement: 'right', arrow: { element: document.getElementById('arrow') } });
    });
    await expect.poll(() => page.evaluate(() => document.getElementById('arrow')!.style.left)).toBe('-8px');
});

test("inheritThemeFrom copies data-bs-theme too, and destroy() restores the panel's own attributes", async ({ page }) => {
    await setup(page, { x: 100, y: 100, w: 80, h: 30 }, { w: 150, h: 60 });
    await page.evaluate(() => {
        const wrap = document.createElement('div');
        wrap.setAttribute('data-theme', 'dark');
        wrap.setAttribute('data-bs-theme', 'dark');
        const ref = document.getElementById('ref')!;
        ref.parentNode!.insertBefore(wrap, ref);
        wrap.appendChild(ref);
        document.getElementById('float')!.setAttribute('data-theme', 'light');
    });
    await anchor(page, { inheritThemeFrom: await page.evaluateHandle(() => document.getElementById('ref')) as any });
    const attrs = () => page.evaluate(() => {
        const f = document.getElementById('float')!;
        return { theme: f.getAttribute('data-theme'), bs: f.getAttribute('data-bs-theme') };
    });
    expect(await attrs()).toEqual({ theme: 'dark', bs: 'dark' });
    await page.evaluate(() => (window as any).__h.destroy());
    expect(await attrs()).toEqual({ theme: 'light', bs: null });
});

test('a modal <dialog> is top layer: an outer transform is not its containing block; panels mount in it', async ({ page }) => {
    await page.evaluate(() => {
        const host = document.createElement('div');
        host.id = 'host';
        host.style.transform = 'translateZ(0)';
        const dialog = document.createElement('dialog');
        dialog.id = 'dlg';
        dialog.innerHTML = '<button id="t">t</button><div id="inner"><div id="f"></div></div>';
        host.appendChild(dialog);
        document.body.appendChild(host);
    });
    const pos = () => page.evaluate(() => {
        const p = (window as any).pureCss.position;
        const cb = p.getFixedPositionOffsetParent(document.getElementById('f'));
        return { cb: cb === window ? 'window' : cb.id, container: p.findOverlayContainer(document.getElementById('t')).id || 'body' };
    });
    // Closed dialog: not top layer, the host's transform traps fixed children; panels go to <body>.
    expect(await pos()).toEqual({ cb: 'host', container: 'body' });
    await page.evaluate(() => (document.getElementById('dlg') as HTMLDialogElement).showModal());
    expect(await pos()).toEqual({ cb: 'window', container: 'dlg' });
});

test('flat tree: a slotted panel resolves through its slot (a transform on the slot wrapper)', async ({ page }) => {
    await page.evaluate(() => {
        const host = document.createElement('div');
        host.id = 'host';
        const root = host.attachShadow({ mode: 'open' });
        root.innerHTML = '<div id="wrap" style="transform:translateZ(0)"><slot></slot></div>';
        host.innerHTML = '<div id="f"></div>';
        document.body.appendChild(host);
    });
    expect(await page.evaluate(() => {
        const cb = (window as any).pureCss.position.getFixedPositionOffsetParent(document.getElementById('f'));
        return cb === window ? 'window' : cb.id;
    })).toBe('wrap');
});
