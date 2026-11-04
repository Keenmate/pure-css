import { test, expect } from './fixtures';

/**
 * One open menu at a time. The fit flyouts ("•••"), the navbar More menu and
 * the navbar dropdowns coordinate through pureCss.menus: opening one closes the
 * others. Runs on the fit-flyout demo, which has two folding toolbars.
 */

test.beforeEach(async ({ page }) => {
    await page.goto('/demo/fit-flyout.html');
    await page.setViewportSize({ width: 1000, height: 600 });
    await page.locator('#w').fill('300');
    await page.locator('#w').dispatchEvent('input');
});

const trigger = (page, n: number) => page.locator('[data-demo-fit]').nth(n).locator('.pc-fit-flyout__trigger');
const openPanels = (page) => page.locator('.pc-fit-flyout__panel--open');

test('opening one flyout closes the other', async ({ page }) => {
    await trigger(page, 1).click();
    await expect(trigger(page, 1)).toHaveAttribute('aria-expanded', 'true');

    await trigger(page, 0).click();
    await expect(trigger(page, 0)).toHaveAttribute('aria-expanded', 'true');
    await expect(trigger(page, 1)).toHaveAttribute('aria-expanded', 'false');
    await expect(openPanels(page)).toHaveCount(1);
});

test('Esc closes the open flyout and leaves none open', async ({ page }) => {
    await trigger(page, 1).click();
    await trigger(page, 0).click();
    await page.keyboard.press('Escape');
    await expect(openPanels(page)).toHaveCount(0);
    await expect(trigger(page, 0)).toBeFocused();
});

test('another menu opening through pureCss.menus closes an open flyout', async ({ page }) => {
    await trigger(page, 0).click();
    await expect(openPanels(page)).toHaveCount(1);
    // What a navbar dropdown / pure-admin menu does when it opens.
    await page.evaluate(() => (window as any).pureCss.menus.closeOthers(() => {}));
    await expect(openPanels(page)).toHaveCount(0);
    await expect(trigger(page, 0)).toHaveAttribute('aria-expanded', 'false');
});

// Navbar dropdowns toggle on tap only when the device can't hover, so this group
// emulates a touch device. Same page, plus a navbar with one dropdown.
test.describe('navbar dropdown and "•••" menus (touch device)', () => {
    test.use({ hasTouch: true, isMobile: true });

    test.beforeEach(async ({ page }) => {
        await page.evaluate(() => {
            document.body.insertAdjacentHTML('afterbegin',
                '<ul class="pc-navmenu" style="position:relative;z-index:1;list-style:none">' +
                '<li class="pc-navmenu__item pc-navmenu__item--has-dropdown">' +
                '<a href="#" class="pc-navmenu__link" id="products">Products</a>' +
                '<ul class="pc-navmenu__dropdown"><li><a href="#a">A</a></li></ul></li></ul>');
        });
        await page.addScriptTag({ url: '/src/js/navbar-dropdown.js' });
    });

    const dropdownOpen = (page) => page.locator('.pc-navmenu__item--has-dropdown.is-open');

    test('opening a dropdown closes an open "•••" menu', async ({ page }) => {
        expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true);
        await trigger(page, 0).click();
        await expect(openPanels(page)).toHaveCount(1);
        await page.locator('#products').click();
        await expect(dropdownOpen(page)).toHaveCount(1);
        await expect(openPanels(page)).toHaveCount(0);
    });

    test('opening a "•••" menu closes an open dropdown', async ({ page }) => {
        await page.locator('#products').click();
        await expect(dropdownOpen(page)).toHaveCount(1);
        await trigger(page, 0).click();
        await expect(openPanels(page)).toHaveCount(1);
        await expect(dropdownOpen(page)).toHaveCount(0);
    });
});

// Menus are overlay layers (group 'menu'). Runs on the test bench, which has a
// "•••" toolbar on the page, in a non-modal side panel and in a modal, plus a
// "legacy" menu that only uses the pureCss.menus registry.
test.describe('menus as overlay layers (demo/menus-overlays.html)', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/demo/menus-overlays.html');
    });

    const dots = (page, name: string) => page.locator(`[data-demo-name="${name}"] .pc-fit-flyout__trigger`);
    const openMenu = (page) => page.locator('.pc-fit-flyout__panel--open');
    // Is the open "•••" panel the element actually painted at its own top edge?
    const onTop = (page) => page.evaluate(() => {
        const panel = document.querySelector('.pc-fit-flyout__panel--open') as HTMLElement;
        const r = panel.getBoundingClientRect();
        return panel.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 10));
    });

    test('a "•••" inside the side panel opens above it; Esc closes the menu, then the panel', async ({ page }) => {
        await page.click('#open-panel');
        await dots(page, 'toolbar (panel)').click();
        expect(await onTop(page)).toBe(true);
        await openMenu(page).locator('button').first().click();
        // A press inside the menu is inside the stack's top layer: nothing closes.
        await expect(page.locator('#panel')).toHaveClass(/side-panel--open/);
        await expect(openMenu(page)).toHaveCount(1);

        await page.keyboard.press('Escape');
        await expect(openMenu(page)).toHaveCount(0);
        await expect(page.locator('#panel')).toHaveClass(/side-panel--open/);
        await page.keyboard.press('Escape');
        await expect(page.locator('#panel')).not.toHaveClass(/side-panel--open/);
    });

    test('a "•••" inside the modal opens above it', async ({ page }) => {
        await page.click('#open-modal');
        await dots(page, 'toolbar (modal)').click();
        expect(await onTop(page)).toBe(true);
        await page.keyboard.press('Escape');
        await expect(openMenu(page)).toHaveCount(0);
        await expect(page.locator('#modal')).toHaveClass(/modal--open/);
    });

    test('opening a panel from the keyboard closes the open menu', async ({ page }) => {
        await dots(page, 'toolbar A').click();
        await page.focus('#open-panel');
        await page.keyboard.press('Enter');
        await expect(page.locator('#panel')).toHaveClass(/side-panel--open/);
        await expect(openMenu(page)).toHaveCount(0);
        expect(await page.evaluate(() => (window as any).pureCss.overlay.count())).toBe(1);
    });

    test('closing a panel closes the menu opened from it', async ({ page }) => {
        await page.click('#open-panel');
        await dots(page, 'toolbar (panel)').click();
        await page.evaluate(() => (window as any).pureCss.overlay.close(document.getElementById('panel')));
        await expect(openMenu(page)).toHaveCount(0);
        expect(await page.evaluate(() => (window as any).pureCss.overlay.count())).toBe(0);
    });

    test('a registry-only menu and a layered menu close each other', async ({ page }) => {
        const legacy = page.locator('[data-demo-name="legacy (page)"]');
        await dots(page, 'toolbar A').click();
        await legacy.locator('.legacy__trigger').click();
        await expect(legacy.locator('.legacy__menu--open')).toHaveCount(1);
        await expect(openMenu(page)).toHaveCount(0);

        await dots(page, 'toolbar A').click();
        await expect(openMenu(page)).toHaveCount(1);
        await expect(legacy.locator('.legacy__menu--open')).toHaveCount(0);
    });
});

test.describe('navbar dropdown submenus as layers (touch device)', () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 1280, height: 900 } });

    test('a submenu keeps its parent open; Esc closes one level per press', async ({ page }) => {
        await page.goto('/demo/menus-overlays.html');
        const products = page.locator('.pc-navbar .pc-navmenu > ul > .pc-navmenu__item--has-dropdown');
        const regions = products.locator('.pc-navmenu__item--has-dropdown');
        await products.locator('> a').tap();
        await regions.locator('> a').tap();
        await expect(products).toHaveClass(/is-open/);
        await expect(regions).toHaveClass(/is-open/);
        await expect(products.locator('> a')).toHaveAttribute('aria-expanded', 'true');

        await page.keyboard.press('Escape');
        await expect(regions).not.toHaveClass(/is-open/);
        await expect(products).toHaveClass(/is-open/);
        await page.keyboard.press('Escape');
        await expect(products).not.toHaveClass(/is-open/);
        await expect(products.locator('> a')).toHaveAttribute('aria-expanded', 'false');
    });
});

// km-overlay-activate: the web components' "one open at a time" channel
// (@keenmate/web-components-core src/overlay/active-overlay.ts). The bench has a
// stand-in dropdown that speaks only that event, like registerOverlay().
test.describe('web components coordination (km-overlay-activate)', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/demo/menus-overlays.html');
    });

    const km = (page) => page.locator('[data-demo-name="km dropdown"]');
    const kmOpen = (page) => km(page).locator('.legacy__menu--open');
    const dots = (page, name: string) => page.locator(`[data-demo-name="${name}"] .pc-fit-flyout__trigger`);
    const openMenu = (page) => page.locator('.pc-fit-flyout__panel--open');

    test('a "•••" menu and a web component dropdown close each other', async ({ page }) => {
        await km(page).locator('.legacy__trigger').click();
        await expect(kmOpen(page)).toHaveCount(1);
        await dots(page, 'toolbar A').click();
        await expect(openMenu(page)).toHaveCount(1);
        await expect(kmOpen(page)).toHaveCount(0);

        await km(page).locator('.legacy__trigger').click();
        await expect(kmOpen(page)).toHaveCount(1);
        await expect(openMenu(page)).toHaveCount(0);
    });

    test('opening a panel closes an open web component dropdown', async ({ page }) => {
        await km(page).locator('.legacy__trigger').click();
        await page.click('#open-panel');
        await expect(kmOpen(page)).toHaveCount(0);
        await expect(page.locator('#panel')).toHaveClass(/side-panel--open/);
    });

    test('dismissAllOverlays() (the ALL_GROUPS wildcard) closes our menus; another group does not', async ({ page }) => {
        await dots(page, 'toolbar A').click();
        // Another group: ignored.
        await page.evaluate(() => document.dispatchEvent(new CustomEvent('km-overlay-activate', { detail: { source: {}, group: 'toolbar' } })));
        await expect(openMenu(page)).toHaveCount(1);
        // core rc18+: the registry Symbol.
        await page.evaluate(() => document.dispatchEvent(new CustomEvent('km-overlay-activate', { detail: { source: undefined, group: Symbol.for('km-overlay-all-groups') } })));
        await expect(openMenu(page)).toHaveCount(0);
    });

    test('a bundle-local ALL_GROUPS Symbol (components on core before rc18) is matched by its name', async ({ page }) => {
        await dots(page, 'toolbar A').click();
        await page.evaluate(() => document.dispatchEvent(new CustomEvent('km-overlay-activate', { detail: { source: undefined, group: Symbol('km-overlay-all-groups') } })));
        await expect(openMenu(page)).toHaveCount(0);
    });

    test('detail.ancestors (core rc19): an activation opened from our layer leaves our menus open', async ({ page }) => {
        await page.evaluate(() => document.addEventListener('km-overlay-activate', (e: any) => { (window as any).__ours = e.detail.source; }, { once: true }));
        await dots(page, 'toolbar A').click();
        await expect(openMenu(page)).toHaveCount(1);
        // A component overlay opened from inside our menu: it names our source as an ancestor.
        await page.evaluate(() => document.dispatchEvent(new CustomEvent('km-overlay-activate', { detail: { source: {}, ancestors: [(window as any).__ours] } })));
        await expect(openMenu(page)).toHaveCount(1);
        await page.evaluate(() => document.dispatchEvent(new CustomEvent('km-overlay-activate', { detail: { source: {}, ancestors: [{}] } })));
        await expect(openMenu(page)).toHaveCount(0);
    });

    test('a registry-only menu opening closes a web component dropdown too (announce)', async ({ page }) => {
        await km(page).locator('.legacy__trigger').click();
        await expect(kmOpen(page)).toHaveCount(1);
        await page.locator('[data-demo-name="legacy (page)"] .legacy__trigger').click();
        await expect(page.locator('[data-demo-name="legacy (page)"] .legacy__menu--open')).toHaveCount(1);
        await expect(kmOpen(page)).toHaveCount(0);
    });
});

// The navbar "More" menu (fit nav folding, data-pc-fit-nav="menu") is a 'menu' layer
// placed by anchor(): it closes the other menus, Esc closes it, it sits under "More".
test.describe('navbar More menu', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/demo/menus-overlays.html');
        await page.locator('#nw').fill('420');
        await page.locator('#nw').dispatchEvent('input');
        await expect(page.locator('.pc-navmenu__item--more')).toBeVisible();
    });

    const more = (page) => page.locator('.pc-navmenu__item--more > a');
    const moreMenu = (page) => page.locator('.pc-navmenu__more-menu');
    const dotsA = (page) => page.locator('[data-demo-name="toolbar A"] .pc-fit-flyout__trigger');

    test('opens under "More", end-aligned, as a layer', async ({ page }) => {
        await more(page).click();
        await expect(moreMenu(page)).toHaveClass(/pc-navmenu__more-menu--open/);
        await expect(more(page)).toHaveAttribute('aria-expanded', 'true');
        await expect.poll(() => page.evaluate(() => {
            const t = document.querySelector('.pc-navmenu__item--more > a')!.getBoundingClientRect();
            const m = document.querySelector('.pc-navmenu__more-menu')!.getBoundingClientRect();
            return { gap: Math.round(m.top - t.bottom), end: Math.round(m.right - t.right), layers: (window as any).pureCss.overlay.count() };
        })).toEqual({ gap: 4, end: 0, layers: 1 });
    });

    test('Esc closes it and focus returns to "More"', async ({ page }) => {
        await more(page).click();
        await page.keyboard.press('Escape');
        await expect(moreMenu(page)).not.toHaveClass(/pc-navmenu__more-menu--open/);
        await expect(more(page)).toBeFocused();
        await expect(more(page)).toHaveAttribute('aria-expanded', 'false');
    });

    test('"More" and a "•••" menu close each other', async ({ page }) => {
        await more(page).click();
        await dotsA(page).click();
        await expect(moreMenu(page)).not.toHaveClass(/pc-navmenu__more-menu--open/);
        await expect(page.locator('.pc-fit-flyout__panel--open')).toHaveCount(1);
        await more(page).click();
        await expect(page.locator('.pc-fit-flyout__panel--open')).toHaveCount(0);
        await expect(moreMenu(page)).toHaveClass(/pc-navmenu__more-menu--open/);
    });
});

// pureCss.position.anchor: the port of web-components-core's anchor() over Floating UI.
test.describe('menu placement (pureCss.position.anchor)', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.goto('/demo/menus-overlays.html');
    });

    const openMenu = (page) => page.locator('.pc-fit-flyout__panel--open');
    const geometry = (page, name: string) => page.evaluate((n) => {
        const t = document.querySelector(`[data-demo-name="${n}"] .pc-fit-flyout__trigger`)!.getBoundingClientRect();
        const m = document.querySelector('.pc-fit-flyout__panel--open')!.getBoundingClientRect();
        return { gapBelow: Math.round(m.top - t.bottom), gapAbove: Math.round(t.top - m.bottom), endDelta: Math.round(m.right - t.right), inView: m.top >= 0 && m.bottom <= innerHeight };
    }, name);

    test('opens under the trigger, end-aligned, 4px away', async ({ page }) => {
        await page.locator('[data-demo-name="toolbar A"] .pc-fit-flyout__trigger').click();
        await expect.poll(() => geometry(page, 'toolbar A')).toMatchObject({ gapBelow: 4, endDelta: 0 });
    });

    test('flips above the trigger when there is no room below', async ({ page }) => {
        await page.locator('[data-demo-name="toolbar (corner)"] .pc-fit-flyout__trigger').click();
        await expect.poll(() => geometry(page, 'toolbar (corner)')).toMatchObject({ gapAbove: 4, inView: true });
    });

    test('inside an open modal <dialog> the menu mounts in the dialog (top layer), back on <body> outside', async ({ page }) => {
        await page.evaluate(() => {
            const d = document.createElement('dialog');
            d.id = 'dlg';
            const tb = document.querySelector('[data-demo-name="toolbar A"]')!;
            (window as any).__home = [tb.parentNode, tb.nextSibling];
            d.appendChild(tb);
            document.body.appendChild(d);
            d.showModal();
        });
        const t = page.locator('[data-demo-name="toolbar A"] .pc-fit-flyout__trigger');
        await expect(t).toBeVisible();
        await t.click();
        await expect(openMenu(page)).toHaveCount(1);
        expect(await page.evaluate(() => document.querySelector('.pc-fit-flyout__panel--open')!.parentElement!.id)).toBe('dlg');
        await page.keyboard.press('Escape');
        await expect(openMenu(page)).toHaveCount(0);
        await page.evaluate(() => {
            const [parent, next] = (window as any).__home;
            const d = document.getElementById('dlg') as HTMLDialogElement;
            parent.insertBefore(d.querySelector('[data-demo-name="toolbar A"]'), next);
            d.close();
        });
        await t.click();
        await expect(openMenu(page)).toHaveCount(1);
        expect(await page.evaluate(() => document.querySelector('.pc-fit-flyout__panel--open')!.parentElement === document.body)).toBe(true);
    });

    test('without Floating UI it falls back to the simple placement', async ({ page }) => {
        await page.evaluate(() => { delete (window as any).FloatingUIDOM; });
        expect(await page.evaluate(() => (window as any).pureCss.position.isAvailable())).toBe(false);
        await page.locator('[data-demo-name="toolbar A"] .pc-fit-flyout__trigger').click();
        await expect.poll(() => geometry(page, 'toolbar A')).toMatchObject({ gapBelow: 4, endDelta: 0 });
    });
});

// pureCss.menus.open(panel, trigger, opts): the one helper every menu opens through
// (fit's "•••" / More here; pure-admin's split button / overflow menu / range panel).
test.describe('pureCss.menus.open', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1000, height: 700 });
        await page.goto('/demo/index.html');
        await page.evaluate(() => {
            document.body.innerHTML =
                '<div id="box" style="overflow:hidden;width:300px;height:60px;margin:100px">' +
                '  <button id="t" style="margin-left:100px;width:80px;height:30px">t</button>' +
                '  <div id="m" style="width:150px;height:50px;display:none">menu</div>' +
                '</div><button id="t2">t2</button><div id="m2" style="width:100px;height:40px;display:none">m2</div>';
            document.documentElement.style.scrollBehavior = 'auto';
        });
        await page.addScriptTag({ url: '/src/js/vendor/floating-ui.min.js' });
        await page.addScriptTag({ url: '/src/js/pure-css.js' });
        await page.addScriptTag({ url: '/src/js/position.js' });
    });

    const open = (page, id: string, trigger: string, opts: Record<string, unknown> = {}) => page.evaluate(([id, trigger, opts]) => {
        const w = window as any;
        w.__closed = w.__closed || [];
        const m = document.getElementById(id as string)!;
        m.style.display = 'block';
        w['__h_' + id] = w.pureCss.menus.open(m, document.getElementById(trigger as string), Object.assign({
            onClose: (r: string) => { m.style.display = 'none'; w.__closed.push(id + ':' + r); }
        }, opts));
    }, [id, trigger, opts] as const);

    const geo = (page, id = 'm', trigger = 't') => page.evaluate(([id, trigger]) => {
        const t = document.getElementById(trigger)!.getBoundingClientRect();
        const m = document.getElementById(id)!.getBoundingClientRect();
        return { gap: Math.round(m.top - t.bottom), start: Math.round(m.left - t.left), end: Math.round(m.right - t.right) };
    }, [id, trigger]);

    test('a menu layer, placed bottom-start 4px under the trigger; Esc closes it', async ({ page }) => {
        await open(page, 'm', 't');
        await expect.poll(() => geo(page)).toMatchObject({ gap: 4, start: 0 });
        expect(await page.evaluate(() => { const o = (window as any).pureCss.overlay; return o.isOpen(document.getElementById('m')); })).toBe(true);
        await expect(page.locator('#t')).toHaveAttribute('aria-expanded', 'true');
        await page.keyboard.press('Escape');
        expect(await page.evaluate(() => (window as any).__closed)).toEqual(['m:escape']);
    });

    test('placement / offset / matchWidth', async ({ page }) => {
        await open(page, 'm', 't', { placement: 'bottom-end', offset: 6, matchWidth: 'exact' });
        await expect.poll(() => geo(page)).toMatchObject({ gap: 6, end: 0 });
        expect(await page.evaluate(() => document.getElementById('m')!.style.width)).toBe('80px');
    });

    test('portal: out of the clipping box while open, back in place on close', async ({ page }) => {
        await open(page, 'm', 't', { portal: true });
        expect(await page.evaluate(() => document.getElementById('m')!.parentElement === document.body)).toBe(true);
        await page.evaluate(() => (window as any).__h_m.close('api'));
        expect(await page.evaluate(() => document.getElementById('m')!.parentElement!.id)).toBe('box');
        expect(await page.evaluate(() => document.getElementById('m')!.previousElementSibling!.id)).toBe('t');
    });

    test('one menu at a time', async ({ page }) => {
        await open(page, 'm', 't');
        await open(page, 'm2', 't2');
        expect(await page.evaluate(() => (window as any).__closed)).toEqual(['m:group']);
    });

    test('closes itself when the trigger stops rendering', async ({ page }) => {
        await open(page, 'm', 't');
        await page.evaluate(() => { document.getElementById('t')!.style.display = 'none'; });
        await expect.poll(() => page.evaluate(() => (window as any).__closed)).toEqual(['m:detached']);
    });

    test('without Floating UI: the fallback spot under the trigger, or opts.place', async ({ page }) => {
        await page.evaluate(() => { delete (window as any).FloatingUIDOM; });
        await open(page, 'm', 't', { placement: 'bottom-end' });
        await expect.poll(() => geo(page)).toMatchObject({ gap: 4, end: 0 });
        await page.evaluate(() => (window as any).__h_m.close('api'));
        await page.evaluate(() => { (window as any).__placed = 0; });
        await page.evaluate(() => {
            const w = window as any;
            const m = document.getElementById('m')!;
            m.style.display = 'block';
            w.pureCss.menus.open(m, document.getElementById('t'), { place: () => { w.__placed++; } });
        });
        expect(await page.evaluate(() => (window as any).__placed)).toBe(1);
    });
});
