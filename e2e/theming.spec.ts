import { test, expect } from './fixtures';

/**
 * The theming contract. pure-css's runtime layer is the --pc-* tokens; the
 * --base-* layer is the authoring source of truth plus one runtime bridge
 * (--pc-border-color: var(--base-border-color, ...)) that Keenmate components
 * also read. These specs pin both the defaults and the two live cascades so a
 * variable rename or a broken link can't slip through.
 */
test.beforeEach(async ({ page }) => {
    await page.goto('/test/theming.html');
});

test('base.css emits the default accent tokens at :root', async ({ page }) => {
    const { pc, base } = await page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement);
        return {
            pc: cs.getPropertyValue('--pc-primary-color').trim(),
            base: cs.getPropertyValue('--base-primary-color').trim()
        };
    });
    expect(pc).toBe('#3b82f6');
    expect(base).toBe('#3b82f6');

    // ...and it renders: default .text-primary is the primary FOREGROUND —
    // the fill 45% toward black (--base-primary-text-color), not the fill itself.
    const color = await page
        .locator('#default-primary')
        .evaluate((el) => getComputedStyle(el).color);
    expect(color).toBe('color(srgb 0.127255 0.280392 0.530588)');
});

test('overriding --pc-primary-text-color re-themes .text-primary live', async ({ page }) => {
    const color = await page
        .locator('#accent-text')
        .evaluate((el) => getComputedStyle(el).color);
    expect(color).toBe('rgb(255, 0, 0)');
});

test('--base-border-color flows through --pc-border-color to a rendered border', async ({ page }) => {
    const borderColor = await page
        .locator('#border-el')
        .evaluate((el) => getComputedStyle(el).borderTopColor);
    expect(borderColor).toBe('rgb(0, 128, 0)');
});

// Motion levels (base-css-variables rc08): data-motion on any element sets the
// four speeds + scroll behaviour for its subtree; the nearest one wins, and
// prefers-reduced-motion beats every level.
test.describe('motion levels (data-motion)', () => {
    const speeds = (page) => page.evaluate(() => {
        const read = (el: Element) => {
            const cs = getComputedStyle(el);
            return ['fast', 'normal', 'medium', 'slow'].map((k) => cs.getPropertyValue(`--base-duration-${k}`).trim())
                .concat(cs.getPropertyValue('--base-scroll-behavior').trim());
        };
        const outer = document.createElement('section');
        const inner = document.createElement('div');
        outer.appendChild(inner);
        document.body.appendChild(outer);
        const out: Record<string, string[]> = { root: read(document.documentElement) };
        for (const level of ['none', 'snappy', 'smooth']) {
            outer.setAttribute('data-motion', level);
            out[level] = read(inner);           // inherited by the subtree
        }
        outer.setAttribute('data-motion', 'smooth');
        inner.setAttribute('data-motion', 'none');
        out.nearest = read(inner);              // the nearest data-motion wins
        return out;
    });

    test('each level sets the contract speeds; the nearest one wins', async ({ page }) => {
        const s = await speeds(page);
        expect(s.root).toEqual(['0.1s', '0.15s', '0.25s', '0.3s', 'smooth']);
        expect(s.none).toEqual(['0s', '0s', '0s', '0s', 'auto']);
        expect(s.snappy).toEqual(['0.05s', '0.08s', '0.12s', '0.15s', 'smooth']);
        expect(s.smooth).toEqual(['0.15s', '0.25s', '0.35s', '0.45s', 'smooth']);
        expect(s.nearest).toEqual(['0s', '0s', '0s', '0s', 'auto']);
    });

    test('prefers-reduced-motion beats every level, even "smooth"', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const s = await speeds(page);
        for (const k of ['root', 'none', 'snappy', 'smooth']) expect(s[k]).toEqual(['0s', '0s', '0s', '0s', 'auto']);
    });
});
