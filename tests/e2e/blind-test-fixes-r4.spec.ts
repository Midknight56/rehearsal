import { expect, test, type Page } from '@playwright/test';
import { openFair } from './helpers';

// Blind test fixes, round 4 (2026-11-22). docs/acceptance/blind-test-fixes-2026-11-22-r4.md lists every problem and its state.
// Overlap and position claims are checked in a real viewport that is scrolled to the place, never on a full page picture.

const sizes = [
  { width: 1440, height: 900 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 1920, height: 1080 },
];

/** Records every scroll request that names a behaviour, so a test can see whether one asked for smooth scrolling. */
async function recordScrolls(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const calls: string[] = [];
    (window as unknown as { __scrolls: string[] }).__scrolls = calls;
    const wrap = <T extends object>(target: T, name: keyof T): void => {
      const original = target[name] as unknown as (...args: unknown[]) => unknown;
      (target as Record<string, unknown>)[name as string] = function (this: unknown, ...args: unknown[]) {
        const first = args[0];
        if (typeof first === 'object' && first !== null) calls.push(`${String(name)}:${(first as { behavior?: string }).behavior ?? 'auto'}`);
        return original.apply(this, args);
      };
    };
    wrap(Element.prototype, 'scrollIntoView');
    wrap(window, 'scrollTo');
    wrap(window, 'scrollBy');
  });
}

const scrolls = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { __scrolls: string[] }).__scrolls);

for (const size of sizes) {
  test.describe(`round 4 at ${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test('R4-1 a finished run shows a result card under Simulate and a button to the replay', async ({ page }, testInfo) => {
      await openFair(page);
      const simulate = page.getByRole('button', { name: 'Simulate', exact: true });
      await simulate.scrollIntoViewIfNeeded();
      await expect(page.getByRole('group', { name: 'Result summary' })).toHaveCount(0);
      await simulate.click();
      await expect(page.getByRole('status')).toContainText('Run complete', { timeout: 60_000 });
      const card = page.getByRole('group', { name: 'Result summary' });
      await expect(card).toBeVisible();
      await expect(card).toBeInViewport({ ratio: 1 });
      const s = (await simulate.boundingBox())!;
      const c = (await card.boundingBox())!;
      // Right under the button: below it, in the same column, and not far from it.
      expect(c.y).toBeGreaterThanOrEqual(s.y + s.height - 1);
      expect(c.y - (s.y + s.height)).toBeLessThanOrEqual(120);
      expect(c.x).toBeLessThan(s.x + s.width);
      // Two or three numbers that matter, each with a name and a unit.
      const numbers = card.locator('dd');
      expect(await numbers.count()).toBeGreaterThanOrEqual(2);
      expect(await numbers.count()).toBeLessThanOrEqual(3);
      for (const text of await numbers.allTextContents()) expect(text).toMatch(/\d/);
      await expect(card).toContainText('Mean wait in line');
      await expect(card).toContainText('Scenario results, not a forecast.');
      // The card does not add a second live region.
      await expect(page.locator('[role="status"], [aria-live]')).toHaveCount(1);
      await page.screenshot({ path: testInfo.outputPath('result-card.png'), fullPage: false });
      // The button goes to the replay.
      const go = card.getByRole('button', { name: 'Watch this run' });
      await go.click();
      const heading = page.getByRole('heading', { name: 'Game view', exact: true });
      await expect(heading).toBeFocused();
      await expect(heading).toBeInViewport();
      await page.screenshot({ path: testInfo.outputPath('replay.png'), fullPage: false });
    });

    test('R4-1 the result card keeps 16 px from the screen edge and 12 px from the controls beside it', async ({ page }) => {
      await openFair(page);
      await page.getByRole('button', { name: 'Simulate', exact: true }).click();
      await expect(page.getByRole('status')).toContainText('Run complete', { timeout: 60_000 });
      const card = page.getByRole('group', { name: 'Result summary' });
      await card.scrollIntoViewIfNeeded();
      const problems = await card.evaluate((el) => {
        const out: string[] = [];
        const W = document.documentElement.clientWidth;
        const r = el.getBoundingClientRect();
        if (r.left < 16 - 0.5 || r.right > W - 16 + 0.5) out.push(`card edge ${r.left} to ${r.right}`);
        for (const node of el.querySelectorAll<HTMLElement>('*')) {
          const b = node.getBoundingClientRect();
          if (b.width === 0) continue;
          if (parseFloat(getComputedStyle(node).fontSize) < 12) out.push(`small text in ${node.tagName}`);
          if (b.right > r.right + 0.5) out.push(`${node.tagName} runs past the card`);
        }
        const go = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Watch this run')!;
        const g = go.getBoundingClientRect();
        if (g.left < 16 - 0.5 || g.right > W - 16 + 0.5) out.push(`button edge ${g.left} to ${g.right}`);
        for (const other of document.querySelectorAll('main button, main input, main select')) {
          if (other === go) continue;
          const o = other.getBoundingClientRect();
          if (o.width === 0) continue;
          const dx = Math.max(o.left - g.right, g.left - o.right, 0);
          const dy = Math.max(o.top - g.bottom, g.top - o.bottom, 0);
          if (dx === 0 && dy === 0) out.push(`overlaps ${other.textContent}`);
          else if (Math.hypot(dx, dy) < 12 - 0.5) out.push(`${other.textContent ?? other.getAttribute('aria-label')} is ${Math.hypot(dx, dy).toFixed(1)} px away`);
        }
        // Not covered by the fixed bottom bar of a phone.
        const nav = document.querySelector('.screen-tabs');
        if (nav !== null && getComputedStyle(nav).position === 'fixed' && r.bottom > nav.getBoundingClientRect().top + 0.5) out.push('card is under the tab bar');
        return out;
      });
      expect(problems).toEqual([]);
    });

    test('R4-1 reduced motion never asks for smooth scrolling, and allowed motion does', async ({ page }) => {
      await recordScrolls(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await openFair(page);
      await page.getByRole('button', { name: 'Simulate', exact: true }).click();
      await expect(page.getByRole('status')).toContainText('Run complete', { timeout: 60_000 });
      await page.getByRole('group', { name: 'Result summary' }).getByRole('button', { name: 'Watch this run' }).click();
      await expect(page.getByRole('heading', { name: 'Game view', exact: true })).toBeFocused();
      expect((await scrolls(page)).filter((c) => c.endsWith(':smooth'))).toEqual([]);
      // The Motion toggle says Reduce on a system that allows motion.
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole('combobox', { name: 'Motion' }).selectOption('reduce');
      await page.evaluate(() => ((window as unknown as { __scrolls: string[] }).__scrolls.length = 0));
      await page.getByRole('button', { name: 'Simulate', exact: true }).click();
      await expect(page.getByRole('status')).toContainText('Run complete', { timeout: 60_000 });
      await page.getByRole('group', { name: 'Result summary' }).getByRole('button', { name: 'Watch this run' }).click();
      expect((await scrolls(page)).filter((c) => c.endsWith(':smooth'))).toEqual([]);
      // With motion allowed the same button scrolls smoothly.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole('combobox', { name: 'Motion' }).selectOption('allow');
      await page.evaluate(() => ((window as unknown as { __scrolls: string[] }).__scrolls.length = 0));
      await page.getByRole('group', { name: 'Result summary' }).getByRole('button', { name: 'Watch this run' }).click();
      expect((await scrolls(page)).some((c) => c.endsWith(':smooth'))).toBe(true);
    });

    test('R4-2 a three step guide above the tables links each step to its place', async ({ page }, testInfo) => {
      await openFair(page);
      const guide = page.getByRole('list', { name: 'How to use this page' });
      await expect(guide).toBeVisible();
      const items = guide.getByRole('listitem');
      await expect(items).toHaveCount(3);
      await expect(items.nth(0)).toContainText('Pick a plan');
      await expect(items.nth(1)).toContainText('Change a number');
      await expect(items.nth(2)).toContainText('Press Simulate');
      // Above the first table, and inside the first screen.
      const g = (await guide.boundingBox())!;
      const arrivals = (await page.getByRole('region', { name: 'Arrivals', exact: true }).boundingBox())!;
      expect(g.y + g.height).toBeLessThanOrEqual(arrivals.y);
      expect(g.y + g.height).toBeLessThanOrEqual(size.height);
      await page.screenshot({ path: testInfo.outputPath('guide.png'), fullPage: false });
      // Each step is a link, and each link lands on its place with focus there.
      const pick = guide.getByRole('link', { name: 'Pick a plan' });
      const change = guide.getByRole('link', { name: 'Change a number' });
      const press = guide.getByRole('link', { name: 'Press Simulate' });
      await change.click();
      await expect(page.getByRole('region', { name: 'Arrivals', exact: true })).toBeInViewport();
      await expect(page.getByRole('textbox', { name: 'count of doors', exact: true })).toBeFocused();
      await expect(page.getByRole('textbox', { name: 'count of doors', exact: true })).toBeInViewport();
      await press.scrollIntoViewIfNeeded();
      await press.click();
      await expect(page.getByRole('button', { name: 'Simulate', exact: true })).toBeFocused();
      await expect(page.getByRole('button', { name: 'Simulate', exact: true })).toBeInViewport();
      await pick.scrollIntoViewIfNeeded();
      await pick.click();
      await expect(page.locator('nav[aria-label="Scenarios"] button[aria-current="true"]')).toBeFocused();
      // Reading size, no dashes between words, 16 px from the edge, 12 px between links.
      const problems = await guide.evaluate((el) => {
        const out: string[] = [];
        const W = document.documentElement.clientWidth;
        if (/[\u2010-\u2015]| - /.test(el.textContent ?? '')) out.push('dash in text');
        const links = [...el.querySelectorAll('a')];
        for (const node of el.querySelectorAll<HTMLElement>('*')) if (node.getBoundingClientRect().width > 0 && parseFloat(getComputedStyle(node).fontSize) < 12) out.push(`small text in ${node.tagName}`);
        for (const [i, a] of links.entries()) {
          const r = a.getBoundingClientRect();
          if (r.left < 16 - 0.5 || r.right > W - 16 + 0.5) out.push(`link edge ${a.textContent}`);
          for (const b of links.slice(i + 1)) {
            const o = b.getBoundingClientRect();
            const gap = Math.hypot(Math.max(o.left - r.right, r.left - o.right, 0), Math.max(o.top - r.bottom, r.top - o.bottom, 0));
            if (gap < 12 - 0.5) out.push(`${a.textContent} and ${b.textContent} are ${gap.toFixed(1)} px apart`);
          }
        }
        return out;
      });
      expect(problems).toEqual([]);
    });

    test('R4-3 the first line of the home page says who it is for and what it does', async ({ page }, testInfo) => {
      await page.goto('/');
      const intro = page.locator('.landing-intro');
      const first = intro.locator('p').first();
      await expect(first).toHaveText('For event organisers: test a check in line or event layout before the day.');
      await expect(page.getByText('A spreadsheet, a floor plan and a game engine, stitched into an event rehearsal.')).toBeVisible();
      // The first line is above the buttons and inside the first screen; the sample and its headline stay.
      const f = (await first.boundingBox())!;
      const button = (await page.getByTestId('try-community-fair').boundingBox())!;
      expect(f.y + f.height).toBeLessThanOrEqual(button.y);
      expect(f.y + f.height).toBeLessThanOrEqual(size.height);
      await expect(page.getByTestId('landing-canvas')).toBeVisible();
      await expect(page.getByText(/One more check-in desk cuts the mean wait by/)).toBeVisible({ timeout: 30_000 });
      await page.screenshot({ path: testInfo.outputPath('landing.png'), fullPage: false });
    });

    test('R4-4 a count of 99,999 marks the field red, and the message does not follow to other screens', async ({ page }, testInfo) => {
      await openFair(page);
      const count = page.getByRole('textbox', { name: 'count of doors', exact: true });
      await count.fill('99999');
      await count.blur();
      await expect(count).toHaveAttribute('aria-invalid', 'true');
      const colour = await count.evaluate((el) => {
        const probe = document.createElement('span');
        probe.style.color = getComputedStyle(document.documentElement).getPropertyValue('--danger');
        document.body.append(probe);
        const danger = getComputedStyle(probe).color;
        probe.remove();
        return { border: getComputedStyle(el).borderTopColor, danger };
      });
      expect(colour.border).toBe(colour.danger);
      await expect(page.locator(`#${await count.getAttribute('aria-describedby')}`)).toHaveText(/At most 5,000 attendees in total \(got 99,999\)/);
      await count.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath('count-99999.png'), fullPage: false });
      await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Compare' }).click();
      await expect(page.getByRole('heading', { level: 1, name: 'Compare scenarios' })).toBeVisible();
      await expect(page.getByRole('status')).not.toContainText('At most 5,000');
      await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Run sheet' }).click();
      await expect(page.getByRole('status')).not.toContainText('At most 5,000');
    });
  });
}

test.describe('round 4 empty status line', () => {
  for (const size of [sizes[0]!, sizes[3]!]) {
    test(`R4-5 the empty status line draws no band and a message does not move the page at ${size.width}x${size.height}`, async ({ page }, testInfo) => {
      test.setTimeout(60_000);
      await page.setViewportSize(size);
      await page.goto('/');
      await expect(page.locator('#status')).toHaveText('');
      const line = (): Promise<string> => page.locator('#status').evaluate((el) => { const s = getComputedStyle(el); return `${s.borderBottomWidth} ${s.borderBottomColor}`; });
      // Transparent: no line under an empty bar.
      expect(await line()).toMatch(/ rgba\(0, 0, 0, 0\)$/);
      await page.screenshot({ path: testInfo.outputPath('landing-top.png'), fullPage: false });
      await openFair(page);
      expect(await line()).toMatch(/ rgba\(0, 0, 0, 0\)$/);
      // A message fills the room that was already there: nothing below it moves.
      const simulate = page.getByRole('button', { name: 'Simulate', exact: true });
      const before = (await simulate.boundingBox())!;
      const barBefore = (await page.locator('#status').boundingBox())!;
      const count = page.getByRole('textbox', { name: 'count of doors', exact: true });
      await count.fill('99999');
      await count.blur();
      await expect(page.getByRole('status')).toContainText('At most 5,000');
      const after = (await simulate.boundingBox())!;
      const barAfter = (await page.locator('#status').boundingBox())!;
      expect(after.y).toBe(before.y);
      expect(barAfter.height).toBe(barBefore.height);
      expect(await line()).not.toMatch(/ rgba\(0, 0, 0, 0\)$/);
    });
  }
});