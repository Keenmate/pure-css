import { test, expect } from './fixtures';

/**
 * pureCss.overlay — the layer stack every overlay opens on. Esc closes only the
 * topmost layer, a press outside closes layers from the top down, lockScroll
 * layers share one ref-counted (iOS-safe) page lock, modal layers trap Tab, and
 * focus goes back to the trigger. Runs on a blank demo page with plain elements.
 */

test.beforeEach(async ({ page }) => {
    await page.goto('/demo/index.html');
    await page.addScriptTag({ url: '/src/js/pure-css.js' });
    await page.evaluate(() => {
        const mk = (id: string, html: string) => {
            const el = document.createElement('div');
            el.id = id;
            el.innerHTML = html;
            document.body.appendChild(el);
            return el;
        };
        mk('a', '<button id="a1">a1</button><button id="a2">a2</button>');
        mk('b', '<button id="b1">b1</button>');
        const t = document.createElement('button');
        t.id = 'trigger';
        t.textContent = 'open';
        document.body.prepend(t);
        const ignored = document.createElement('div');
        ignored.id = 'menu';
        ignored.setAttribute('data-pc-overlay-ignore', '');
        ignored.textContent = 'menu on body';
        document.body.appendChild(ignored);
        document.body.style.minHeight = '3000px';
        (window as any).log = [];
    });
});

const open = (page, id: string, opts: Record<string, unknown> = {}) =>
    page.evaluate(
        ([id, opts]) => {
            const o: any = { ...(opts as object) };
            if (o.trigger) o.trigger = document.getElementById(o.trigger);
            o.onClose = (reason: string) => (window as any).log.push(`${id}:${reason}`);
            (window as any).pureCss.overlay.open(document.getElementById(id as string), o);
        },
        [id, opts] as const
    );
const count = (page) => page.evaluate(() => (window as any).pureCss.overlay.count());
const closed = (page) => page.evaluate(() => (window as any).log);

test('Esc closes only the topmost layer', async ({ page }) => {
    await open(page, 'a');
    await open(page, 'b');
    expect(await count(page)).toBe(2);
    await page.keyboard.press('Escape');
    expect(await closed(page)).toEqual(['b:escape']);
    await page.keyboard.press('Escape');
    expect(await closed(page)).toEqual(['b:escape', 'a:escape']);
});

test('a layer that refuses Esc stops it there', async ({ page }) => {
    await open(page, 'a');
    await open(page, 'b', { closeOnEsc: false });
    await page.keyboard.press('Escape');
    expect(await count(page)).toBe(2);
});

test('an Esc handled by a component (preventDefault) is skipped', async ({ page }) => {
    await open(page, 'a');
    await page.evaluate(() =>
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.preventDefault(); }, { once: true })
    );
    await page.keyboard.press('Escape');
    expect(await count(page)).toBe(1);
});

test('a press outside closes layers top-down until one contains it', async ({ page }) => {
    await open(page, 'a');
    await open(page, 'b');
    await page.locator('#a1').click();          // outside b, inside a
    expect(await closed(page)).toEqual(['b:outside']);
    await page.locator('#menu').click();        // data-pc-overlay-ignore → inside
    expect(await count(page)).toBe(1);
    await page.mouse.click(5, 900);             // outside everything
    expect(await closed(page)).toEqual(['b:outside', 'a:outside']);
});

test('lockScroll pins the page and restores the scroll position; locks are ref-counted', async ({ page }) => {
    await page.evaluate(() => window.scrollTo(0, 600));
    await open(page, 'a', { lockScroll: true });
    await open(page, 'b', { lockScroll: true });
    const locked = await page.evaluate(() => ({
        pos: document.body.style.position,
        top: document.body.style.top,
        overflow: document.body.style.overflow,
        locked: (window as any).pureCss.overlay.isScrollLocked()
    }));
    expect(locked).toEqual({ pos: 'fixed', top: '-600px', overflow: 'hidden', locked: true });
    await page.keyboard.press('Escape');        // b closes, a still holds the lock
    expect(await page.evaluate(() => document.body.style.position)).toBe('fixed');
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => ({ pos: document.body.style.position, y: window.scrollY }))).toEqual({ pos: '', y: 600 });
});

// The lock is shared with @keenmate/web-components-core through
// globalThis[Symbol.for('km-scroll-lock')] = { count, saved }. These stand in for
// core by driving that object exactly as its lockBodyScroll() does.
test.describe('scroll lock shared with the web components', () => {
    const KEY = 'km-scroll-lock';

    test('core holds the lock first: pure-css joins the count and leaves the pin to the last release', async ({ page }) => {
        await page.evaluate(() => window.scrollTo(0, 400));
        await page.evaluate((key) => {      // core: 0→1, pins the body
            const s = ((globalThis as any)[Symbol.for(key)] ??= { count: 0, saved: null });
            const b = document.body;
            s.saved = { scrollX: 0, scrollY: scrollY, style: { position: '', top: '', left: '', right: '', width: '', overflow: '' } };
            Object.assign(b.style, { position: 'fixed', top: `-${scrollY}px`, left: '0px', right: '0', width: '100%', overflow: 'hidden' });
            s.count++;
        }, KEY);
        const release = await page.evaluateHandle(() => (window as any).pureCss.overlay.lockBodyScroll());
        expect(await page.evaluate((key) => (globalThis as any)[Symbol.for(key)].count, KEY)).toBe(2);

        await page.evaluate((r: any) => r(), release);   // pure-css releases first: still pinned
        expect(await page.evaluate(() => document.body.style.position)).toBe('fixed');
        expect(await page.evaluate(() => (window as any).pureCss.overlay.isScrollLocked())).toBe(true);
    });

    test('pure-css holds the lock first: core releasing last unpins and restores the scroll', async ({ page }) => {
        await page.evaluate(() => window.scrollTo(0, 500));
        const release = await page.evaluateHandle(() => (window as any).pureCss.overlay.lockBodyScroll());
        const saved = await page.evaluate((key) => {
            const s = (globalThis as any)[Symbol.for(key)];
            s.count++;                        // core joins
            return { count: s.count, scrollY: s.saved.scrollY, keys: Object.keys(s.saved.style).sort() };
        }, KEY);
        expect(saved).toEqual({ count: 2, scrollY: 500, keys: ['left', 'overflow', 'padding-right', 'position', 'right', 'top', 'width'] });

        await page.evaluate((r: any) => r(), release);   // pure-css releases: core still holds it
        expect(await page.evaluate(() => document.body.style.position)).toBe('fixed');

        await page.evaluate((key) => {      // core: 1→0, restores the saved styles + scroll
            const s = (globalThis as any)[Symbol.for(key)];
            s.count--;
            const saved = s.saved; s.saved = null;
            for (const p of Object.keys(saved.style)) {
                if (saved.style[p]) document.body.style.setProperty(p, saved.style[p]);
                else document.body.style.removeProperty(p);
            }
            window.scrollTo({ left: saved.scrollX, top: saved.scrollY, behavior: 'instant' as ScrollBehavior });
        }, KEY);
        expect(await page.evaluate(() => ({ pos: document.body.style.position, inline: document.body.getAttribute('style') || '', y: scrollY })))
            .toEqual({ pos: '', inline: expect.not.stringMatching(/fixed|overflow/), y: 500 });
    });

    test('the pinned body is padded by the scrollbar width, and the padding comes back off', async ({ page }) => {
        await page.evaluate(() => { document.body.style.paddingRight = '3px'; });
        const scrollbar = await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth);
        const release = await page.evaluateHandle(() => (window as any).pureCss.overlay.lockBodyScroll());
        expect(await page.evaluate(() => document.body.style.paddingRight)).toBe(scrollbar > 0 ? `${3 + scrollbar}px` : '3px');
        await page.evaluate((r: any) => r(), release);
        expect(await page.evaluate(() => document.body.style.paddingRight)).toBe('3px');
    });

    test('<html> gets overflow-x: hidden while locked (saved.rootStyle), its own inline value comes back', async ({ page }) => {
        await page.evaluate(() => { document.documentElement.style.overflowX = 'clip'; });
        const release = await page.evaluateHandle(() => (window as any).pureCss.overlay.lockBodyScroll());
        const locked = await page.evaluate((key) => ({
            overflowX: document.documentElement.style.overflowX,
            rootStyle: (globalThis as any)[Symbol.for(key)].saved.rootStyle
        }), KEY);
        expect(locked).toEqual({ overflowX: 'hidden', rootStyle: { 'overflow-x': 'clip' } });
        await page.evaluate((r: any) => r(), release);
        expect(await page.evaluate(() => document.documentElement.style.overflowX)).toBe('clip');
    });

    test('saved.body: a <body> swapped while locked — the OLD body is unpinned, the new one untouched', async ({ page }) => {
        const release = await page.evaluateHandle(() => (window as any).pureCss.overlay.lockBodyScroll());
        const result = await page.evaluate(([key, r]: any) => {
            const old = document.body;
            const s = (globalThis as any)[Symbol.for(key)];
            const recorded = s.saved.body === old;
            const fresh = document.createElement('body');
            fresh.style.overflow = 'scroll';
            document.documentElement.replaceChild(fresh, old);
            r();
            return { recorded, oldPos: old.style.position, freshOverflow: fresh.style.overflow, freshPos: fresh.style.position };
        }, [KEY, release] as const);
        expect(result).toEqual({ recorded: true, oldPos: '', freshOverflow: 'scroll', freshPos: '' });
    });
});

test('modal layers trap Tab; focus goes back to the trigger with aria-expanded', async ({ page }) => {
    await page.locator('#trigger').focus();
    await open(page, 'a', { modal: true, trigger: 'trigger' });
    await expect(page.locator('#trigger')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#a1')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('#a2')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('#a1')).toBeFocused();   // wrapped, never left the layer
    await page.keyboard.press('Escape');
    await expect(page.locator('#trigger')).toBeFocused();
    await expect(page.locator('#trigger')).toHaveAttribute('aria-expanded', 'false');
});

test('canClose can refuse; handle.close reports the reason', async ({ page }) => {
    await page.evaluate(() => {
        const w = window as any;
        w.allow = false;
        w.layer = w.pureCss.overlay.open(document.getElementById('a'), {
            canClose: () => w.allow,
            onClose: (r: string) => w.log.push('a:' + r)
        });
    });
    await page.keyboard.press('Escape');
    expect(await count(page)).toBe(1);
    await page.evaluate(() => { (window as any).allow = true; (window as any).layer.close('done'); });
    expect(await closed(page)).toEqual(['a:done']);
});

test('observeKeyboardInset pins the panel to the visual viewport; cleanup cancels a pending frame and restores the inline styles', async ({ page }) => {
    const r = await page.evaluate(async () => {
        const ov = (window as any).pureCss.overlay;
        const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
        const panel = document.getElementById('a')!;

        const stop = ov.observeKeyboardInset(panel);
        await frame();
        const pinned = panel.style.height === visualViewport!.height + 'px';
        stop();
        const cleared = panel.style.height === '' && panel.style.top === '';

        // Cleanup right after observing: the first frame is still queued. It must not
        // re-apply the inline height after cleanup (the bug core fixed first).
        ov.observeKeyboardInset(panel)();
        await frame();
        const afterQueuedFrame = panel.style.height;

        // The cleanup puts back the inline height / top the panel had before, not ''.
        panel.style.height = '50%';
        panel.style.top = '10px';
        const stop2 = ov.observeKeyboardInset(panel);
        await frame();
        stop2();
        return { pinned, cleared, afterQueuedFrame, restored: panel.style.height + ' ' + panel.style.top };
    });
    expect(r).toEqual({ pinned: true, cleared: true, afterQueuedFrame: '', restored: '50% 10px' });
});
