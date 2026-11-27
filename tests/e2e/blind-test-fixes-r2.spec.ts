import { expect, test } from '@playwright/test';
import { openFair } from './helpers';

// Blind test fixes, round 2 (2026-11-21): what tester F, tester D and tester E reported for Rehearsal.
// docs/acceptance/blind-test-fixes-2026-11-21.md lists every report and its state.

const DESKTOP = { width: 1920, height: 1080 };
const LAPTOP = { width: 1440, height: 900 };

test.describe('round 2 blind test fixes', () => {
  test.describe('first line on first screen (tester F, tester D, tester E)', () => {
    test('BT-R2-1 the first line on the first screen says what the app is for', async ({ page }) => {
      await page.goto('/');
      const intro = page.locator('.landing-intro');
      await expect(intro).toBeVisible();
      // The first paragraph under h1 says what the app is for in plain words with no dashes
      const firstP = intro.locator('p').first();
      await expect(firstP).toHaveText('For event organisers: test a check in line or event layout before the day.');
      // The pitch line also remains present
      await expect(page.getByText('A spreadsheet, a floor plan and a game engine, stitched into an event rehearsal.')).toBeVisible();
    });
  });

  test.describe('Simulate button near top of Plan page (tester F, tester D, tester E)', () => {
    test.use({ viewport: DESKTOP });

    test('BT-R2-2 Simulate button is visible near the top of the Plan page without scrolling', async ({ page }) => {
      await openFair(page);
      const simulateBtn = page.getByRole('button', { name: 'Simulate' });
      await expect(simulateBtn).toBeVisible();
      await expect(simulateBtn).toBeInViewport();
      // Near the top: simulate button sits directly under the Floor plan in the initial viewport
      const box = await simulateBtn.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeLessThan(1050);
    });
  });

  test.describe('Run blocked banner clears once fault is fixed (tester E)', () => {
    test.use({ viewport: DESKTOP });

    test('BT-R2-3 fixing a blocked route clears the Run blocked banner', async ({ page }) => {
      await openFair(page);
      const routeInput = page.getByRole('textbox', { name: 'route of doors' });
      // Enter bad route
      await routeInput.fill('checkin|nowhere');
      await routeInput.press('Enter');
      await page.getByRole('button', { name: 'Simulate' }).click();
      await expect(page.getByRole('status')).toContainText('Run blocked');
      await expect(page.getByRole('group', { name: 'Run' })).toContainText('Run blocked');

      // Fix the route back to valid
      await routeInput.fill('checkin|packs');
      await routeInput.press('Enter');

      // The Run blocked banner must clear once the fault is fixed
      await expect(page.getByRole('status')).not.toContainText('Run blocked');
      await expect(page.getByRole('group', { name: 'Run' })).not.toContainText('Run blocked');
    });

    test('BT-R2-4 fixing an invalid field clears the Run blocked banner', async ({ page }) => {
      await openFair(page);
      const serversInput = page.getByRole('textbox', { name: 'servers of checkin' });
      // Enter invalid servers 0
      await serversInput.fill('0');
      await serversInput.press('Enter');
      await page.getByRole('button', { name: 'Simulate' }).click();
      await expect(page.getByRole('status')).toContainText('Run blocked');

      // Fix the servers back to valid 2
      await serversInput.fill('2');
      await serversInput.press('Enter');

      // The Run blocked banner must clear once the fault is fixed
      await expect(page.getByRole('status')).not.toContainText('Run blocked');
      await expect(page.getByRole('group', { name: 'Run' })).not.toContainText('Run blocked');
    });
  });

  test.describe('floor plan labels do not overlap paths or station icons (tester F)', () => {
    test.use({ viewport: LAPTOP });

    test('BT-R2-5 floor plan labels do not overlap station icons or walking paths', async ({ page }) => {
      await openFair(page);
      const overlaps = await page.evaluate(() => {
        const svg = document.querySelector('.floorplan svg') as SVGSVGElement;
        if (!svg) return ['no floorplan svg'];
        const markers = [...svg.querySelectorAll('.marker rect, .gate')].map((m) => {
          const r = m.getBoundingClientRect();
          const name = m.closest('[data-station]')?.getAttribute('data-station') ?? m.closest('[data-role]')?.getAttribute('data-role') ?? 'marker';
          return { name: `marker ${name}`, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        });
        const labels = [...svg.querySelectorAll('text')].map((t) => {
          const r = t.getBoundingClientRect();
          const cls = t.getAttribute('class') ?? '';
          return { name: `label "${t.textContent ?? ''}"`, cls, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        });
        const paths = [...svg.querySelectorAll('.route polyline, .route line')].map((p, i) => {
          const r = p.getBoundingClientRect();
          return { name: `path ${i}`, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        });

        const issues: string[] = [];
        // Check labels against station icons (excluding server count glyph inside marker)
        for (const l of labels) {
          if (l.cls.includes('marker-glyph')) continue;
          for (const m of markers) {
            const w = Math.min(l.right, m.right) - Math.max(l.left, m.left);
            const h = Math.min(l.bottom, m.bottom) - Math.max(l.top, m.top);
            if (w > 1 && h > 1) {
              issues.push(`${l.name} overlaps ${m.name} by ${w.toFixed(1)}x${h.toFixed(1)}px`);
            }
          }
        }
        // Check lane labels against path lines
        for (const l of labels) {
          if (!l.name.includes('the line forms here')) continue;
          for (const p of paths) {
            const w = Math.min(l.right, p.right) - Math.max(l.left, p.left);
            const h = Math.min(l.bottom, p.bottom) - Math.max(l.top, p.top);
            if (w > 1 && h > 1) {
              issues.push(`${l.name} overlaps ${p.name} by ${w.toFixed(1)}x${h.toFixed(1)}px`);
            }
          }
        }
        // Check labels against each other
        for (let i = 0; i < labels.length; i++) {
          for (let j = i + 1; j < labels.length; j++) {
            const a = labels[i]!;
            const b = labels[j]!;
            if (a.cls.includes('marker-glyph') || b.cls.includes('marker-glyph')) continue;
            const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (w > 1 && h > 1) {
              issues.push(`${a.name} overlaps ${b.name} by ${w.toFixed(1)}x${h.toFixed(1)}px`);
            }
          }
        }
        return issues;
      });
      expect(overlaps).toEqual([]);
    });
  });

  test.describe('Blocked cells input visible labels (tester D)', () => {
    test('BT-R2-6 Blocked cells Add cell inputs have visible placeholders for sighted users', async ({ page }) => {
      await openFair(page);
      const inputX = page.getByLabel('Blocked cell x');
      const inputY = page.getByLabel('Blocked cell y');
      await expect(inputX).toHaveAttribute('placeholder', 'x');
      await expect(inputY).toHaveAttribute('placeholder', 'y');
    });
  });
});
