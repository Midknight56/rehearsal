import { expect, test } from '@playwright/test';
import { openFair } from './helpers';

const sizes = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 1920, height: 1080 },
];

for (const size of sizes) {
  test.describe(`round 3 at ${size.width}x${size.height}`, () => {
    test.use({ viewport: size, reducedMotion: 'reduce' });

    test('R3 floor plan text is at least 12 screen pixels after Fit', async ({ page }) => {
      await openFair(page);
      await page.getByRole('button', { name: 'Fit', exact: true }).first().click();
      const small = await page.locator('.floorplan svg').evaluate((svg) => {
        return [...svg.querySelectorAll('text')].flatMap((text) => {
          if (getComputedStyle(text).display === 'none' || text.getBoundingClientRect().width === 0) return [];
          const scale = text.getScreenCTM();
          const pixels = parseFloat(getComputedStyle(text).fontSize) * Math.hypot(scale?.c ?? 0, scale?.d ?? 1);
          return pixels < 11.95 ? [`${text.textContent}: ${pixels.toFixed(2)} px`] : [];
        });
      });
      expect(small).toEqual([]);
    });

    test('R3 scenario choices explain that they switch the plan without running a comparison', async ({ page }, testInfo) => {
      await openFair(page);
      const choices = page.getByRole('navigation', { name: 'Scenarios', exact: true });
      await expect(choices).toContainText('Choose the plan to edit. To test two plans, open Compare.');
      await page.screenshot({ path: testInfo.outputPath('choices.png'), fullPage: false });
      await choices.getByTestId('scenario-tab-plus-one-checkin').click();
      await expect(page.getByRole('heading', { name: 'Harbor Hall Community Fair: extra check-in staff', exact: true })).toBeVisible();
      await expect(page.getByRole('textbox', { name: 'servers of checkin', exact: true })).toHaveValue('2');
      await expect(page.getByTestId('run-comparison')).toHaveCount(0);
      await expect(page.getByRole('status')).not.toContainText('Run complete');
    });

    test('R3 route warns while typing and clears when corrected', async ({ page }, testInfo) => {
      await openFair(page);
      const route = page.getByRole('textbox', { name: 'route of doors', exact: true });
      await route.fill('invalid|station|xyz!@#$');
      await expect(route).toBeFocused();
      await expect(route).toHaveAttribute('aria-invalid', 'true');
      await expect(page.locator(`#${await route.getAttribute('aria-describedby')}`)).toHaveText('Station "invalid" is not defined.');
      await page.locator(`#${await route.getAttribute('aria-describedby')}`).scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath('route-warning.png'), fullPage: false });
      await page.getByRole('button', { name: 'Simulate', exact: true }).click();
      await expect(page.getByRole('status')).toContainText('Run blocked');
      await route.fill('checkin|packs');
      await expect(route).not.toHaveAttribute('aria-invalid', 'true');
      await route.press('Enter');
      await expect(page.getByRole('status')).not.toContainText('Run blocked');
      await page.getByRole('button', { name: 'Simulate', exact: true }).click();
      await expect(page.getByRole('status')).toContainText('Run complete');
    });

    test('R3 viewport toolbar and last controls remain reachable above navigation', async ({ page }, testInfo) => {
      await openFair(page);
      // Scroll each claimed area into a real viewport. Full page captures cannot establish overlap.
      for (const selector of ['.toolbar[aria-label="Edit"]', '.floorplan .toolbar', 'main']) {
        const target = page.locator(selector).first();
        await target.scrollIntoViewIfNeeded();
        if (selector === 'main') await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const issues = await page.evaluate(() => {
          const nav = document.querySelector('.screen-tabs')!;
          const fixed = getComputedStyle(nav).position === 'fixed';
          const top = fixed ? nav.getBoundingClientRect().top : innerHeight;
          const out: string[] = [];
          for (const control of document.querySelectorAll<HTMLElement>('main button, main input, main select')) {
            const r = control.getBoundingClientRect();
            if (r.width === 0 || r.height === 0 || r.top < 0 || r.bottom > top) continue;
            const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            if (hit !== control && !control.contains(hit)) out.push(control.getAttribute('aria-label') ?? control.textContent ?? control.tagName);
          }
          return out;
        });
        expect(issues).toEqual([]);
        await page.screenshot({ path: testInfo.outputPath(`${selector === 'main' ? 'bottom' : selector.includes('floorplan') ? 'zoom' : 'edit'}.png`), fullPage: false });
      }
      const last = page.locator('main button, main input, main select').last();
      await last.scrollIntoViewIfNeeded();
      const rect = await last.boundingBox();
      const nav = await page.locator('.screen-tabs').boundingBox();
      expect(rect).not.toBeNull();
      if (size.width <= 640) expect(rect!.y + rect!.height).toBeLessThanOrEqual(nav!.y);
      await expect(last).toBeInViewport();
    });

    test('R3 tables use readable phone cards and keep fields inside the screen', async ({ page }) => {
      await openFair(page);
      for (const name of ['Arrivals', 'Stations']) {
        const panel = page.getByRole('region', { name, exact: true });
        const problems = await panel.evaluate((el) => {
          const out: string[] = [];
          const table = el.querySelector('table')!;
          if (innerWidth <= 640 && getComputedStyle(table).display !== 'block') out.push('not phone cards');
          for (const input of el.querySelectorAll('input, select, button')) {
            const r = input.getBoundingClientRect();
            if (r.left < 16 || r.right > innerWidth - 16) out.push(`outside edges: ${input.getAttribute('aria-label')}`);
            if (parseFloat(getComputedStyle(input).fontSize) < 12) out.push('small text');
          }
          return out;
        });
        expect(problems).toEqual([]);
      }
    });

    test('R3 file picker uses the app font and border on landing and Plan', async ({ page }) => {
      await page.goto('/');
      for (const screen of ['landing', 'plan']) {
        if (screen === 'plan') await page.getByTestId('try-community-fair').click();
        const file = page.locator('input[type="file"]').first();
        await file.scrollIntoViewIfNeeded();
        const style = await file.evaluate((el) => {
          const button = getComputedStyle(el, '::file-selector-button');
          return { border: button.borderTopStyle, colour: button.color, font: button.fontFamily, background: button.backgroundColor };
        });
        expect(style.border).toBe('solid');
        expect(style.background).toBe('rgba(0, 0, 0, 0)');
        expect(style.font).toContain('Schibsted');
      }
    });
  });
}
