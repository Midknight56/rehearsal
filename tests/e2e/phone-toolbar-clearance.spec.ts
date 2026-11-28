// phone-toolbar-clearance: the Edit toolbar of the Plan screen against the fixed bottom tab bar on phones.
// Spec: .kiro/specs/phone-toolbar-clearance. Headless Chromium, one worker, the ports of playwright.config.ts.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { openFair } from './helpers';

type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number };

const SIZES = [
  { name: '360x640', width: 360, height: 640, phone: true },
  { name: '390x844', width: 390, height: 844, phone: true },
  { name: '1440x900', width: 1440, height: 900, phone: false },
] as const;

const EDIT_CONTROLS = 'div[aria-label="Edit"] button, div[aria-label="Edit"] input[type="file"], div[aria-label="Edit"] select';

async function box(l: Locator): Promise<Box> {
  return l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
  });
}

const intersects = (a: Box, b: Box): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

async function navBox(page: Page): Promise<Box> {
  return box(page.getByRole('navigation', { name: 'Screens' }));
}

/** Hit tests one control: its centre and a point 3 px inside every edge and corner must land on it, or on its own label for a file input. */
async function expectHitTestable(l: Locator, what: string): Promise<void> {
  const points = [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0], [0.5, 1], [0, 0.5], [1, 0.5]] as const;
  for (const [fx, fy] of points) {
    const ok = await l.evaluate((el, [x, y]) => {
      const r = el.getBoundingClientRect();
      const inset = 3;
      const px = x === 0.5 ? r.left + r.width / 2 : x === 0 ? r.left + inset : r.right - inset;
      const py = y === 0.5 ? r.top + r.height / 2 : y === 0 ? r.top + inset : r.bottom - inset;
      const hit = document.elementFromPoint(px, py);
      return hit !== null && (hit === el || el.contains(hit) || el.closest('label')?.contains(hit) === true);
    }, [fx, fy]);
    expect(ok, `${what} hit test at ${fx},${fy}`).toBe(true);
  }
}

async function expectFullyAbove(l: Locator, size: { width: number; phone: boolean; height: number }, what: string, nav: Box): Promise<void> {
  const b = await box(l);
  expect(b.top, `${what} top`).toBeGreaterThanOrEqual(0);
  expect(b.left, `${what} left`).toBeGreaterThanOrEqual(0);
  expect(b.right, `${what} right`).toBeLessThanOrEqual(size.width);
  expect(b.bottom, `${what} bottom above the tab bar`).toBeLessThanOrEqual(size.phone ? nav.top : size.height);
}
for (const size of SIZES) {
  test.describe(`Edit toolbar at ${size.name}`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test('no initially visible edit control meets the tab bar; no horizontal overflow', async ({ page }) => {
      await openFair(page);
      const nav = await navBox(page);
      const controls = page.locator(EDIT_CONTROLS);
      const count = await controls.count();
      expect(count).toBeGreaterThanOrEqual(8);
      for (let i = 0; i < count; i++) {
        const b = await box(controls.nth(i));
        const limit = size.phone ? nav.top : size.height;
        const visible = b.bottom > 0 && b.top < limit && b.width > 0;
        if (!visible) continue;
        // The part of the control inside the usable viewport is never under the bar: its middle hits the control itself.
        const midY = (Math.max(b.top, 0) + Math.min(b.bottom, limit)) / 2;
        const midX = (b.left + b.right) / 2;
        const ok = await controls.nth(i).evaluate((el, [x, y]) => { const h = document.elementFromPoint(x, y); return h !== null && (el === h || el.contains(h) || el.closest('label')?.contains(h) === true); }, [midX, midY]);
        expect(ok, `control ${i} visible part at ${midX},${midY} reaches the control, not the tab bar`).toBe(true);
        expect(intersects({ ...b, top: Math.max(b.top, 0), bottom: Math.min(b.bottom, limit) }, nav)).toBe(false);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      if (!size.phone) {
        // Desktop: the tab bar is in the top bar and covers no control.
        for (let i = 0; i < count; i++) {
          const b = await box(controls.nth(i));
          if (b.bottom > 0 && b.top < size.height) expect(intersects(b, nav), `control ${i}`).toBe(false);
        }
      }
    });

    test('Undo and Redo are grouped with their reasons and tidy', async ({ page }) => {
      await openFair(page);
      const edit = page.getByRole('group', { name: 'Edit' });
      const undo = edit.getByRole('button', { name: 'Undo' });
      const redo = edit.getByRole('button', { name: 'Redo' });
      await expect(undo).toHaveAttribute('aria-disabled', 'true');
      await expect(redo).toHaveAttribute('aria-disabled', 'true');
      const undoReason = edit.getByText('Nothing to undo.');
      const redoReason = edit.getByText('Nothing to redo.');
      await expect(undoReason).toBeVisible();
      await expect(redoReason).toBeVisible();
      const [u, ur, r, rr] = [await box(undo), await box(undoReason), await box(redo), await box(redoReason)];
      // Each reason sits with its own button: beside it (desktop) or directly underneath it, left aligned (phone).
      for (const [b, reason] of [[u, ur], [r, rr]] as const) {
        const beside = Math.abs((b.top + b.bottom) / 2 - (reason.top + reason.bottom) / 2) <= 8 && reason.left >= b.right && reason.left - b.right <= 16;
        const under = reason.top >= b.bottom - 1 && reason.top - b.bottom <= 8 && Math.abs(reason.left - b.left) <= 2;
        expect(beside || under, `reason ${JSON.stringify(reason)} against button ${JSON.stringify(b)}`).toBe(true);
        if (size.phone) expect(under).toBe(true);
      }
      // Each pair is one group: a parent holding that button and its reason and no other edit control.
      for (const btn of [undo, redo]) {
        const ok = await btn.evaluate((el) => {
          const p = el.parentElement;
          return p !== null && p.getAttribute('aria-label') !== 'Edit' && p.querySelector('.muted') !== null && p.querySelectorAll('button').length === 1;
        });
        expect(ok).toBe(true);
      }
      // Logical DOM order: Undo, its reason, Redo, its reason.
      const order = await edit.evaluate((g) => Array.from(g.querySelectorAll('button, .muted')).slice(0, 4).map((e) => e.textContent));
      expect(order).toEqual(['Undo', 'Nothing to undo.', 'Redo', 'Nothing to redo.']);
      // One tidy horizontal row of buttons at every size.
      expect(Math.abs(u.top - r.top)).toBeLessThanOrEqual(2);
      expect(Math.abs(u.height - r.height)).toBeLessThanOrEqual(1);
      expect(r.left).toBeGreaterThanOrEqual(u.right);
      expect(r.right).toBeLessThanOrEqual(size.width);
    });
    test('on first open Undo and Redo are fully visible and hit-testable above the tabs', async ({ page }) => {
      await openFair(page);
      const nav = await navBox(page);
      const edit = page.getByRole('group', { name: 'Edit' });
      for (const name of ['Undo', 'Redo']) {
        const button = edit.getByRole('button', { name });
        await expectFullyAbove(button, size, name, nav);
        await expectFullyAbove(edit.getByText(name === 'Undo' ? 'Nothing to undo.' : 'Nothing to redo.'), size, `${name} reason`, nav);
        await expectHitTestable(button, name);
      }
      if (size.phone && size.width === 360) await page.screenshot({ path: 'docs/acceptance/img/phone-toolbar-360x640.png' });
    });

    test('on first open Open JSON is fully visible and hit-testable above the tabs (390 x 844 and desktop)', async ({ page }) => {
      test.skip(size.width === 360, 'at 360 x 640 Open JSON is reached by scrolling; the next test covers that');
      await openFair(page);
      const nav = await navBox(page);
      const input = page.getByTestId('import-json').first();
      await expectFullyAbove(input, size, 'Open JSON input', nav);
      await expectFullyAbove(input.locator('xpath=ancestor::label[1]'), size, 'Open JSON label', nav);
      await expectHitTestable(input, 'Open JSON');
      if (size.width === 390) await page.screenshot({ path: 'docs/acceptance/img/phone-toolbar-390x844.png' });
    });

    test('the landing page keeps normal document scroll and the app reserves the bar only with it', async ({ page }) => {
      await page.goto('/');
      const landing = await page.evaluate(() => ({ nav: document.querySelector('.screen-tabs') !== null, body: getComputedStyle(document.body).overflowY, root: getComputedStyle(document.getElementById('root') as HTMLElement).overflowY, rootH: (document.getElementById('root') as HTMLElement).getBoundingClientRect().height, vh: window.innerHeight }));
      expect(landing.nav).toBe(false);
      expect(landing.body).not.toBe('hidden');
      expect(landing.root).toBe('visible');
      await page.getByTestId('try-community-fair').click();
      await expect(page.getByRole('navigation', { name: 'Screens' })).toBeVisible();
      const app = await page.evaluate(() => ({ root: getComputedStyle(document.getElementById('root') as HTMLElement).overflowY, rootBottom: (document.getElementById('root') as HTMLElement).getBoundingClientRect().bottom, vh: window.innerHeight }));
      if (size.phone) {
        expect(app.root).toBe('auto');
        expect(app.rootBottom).toBeLessThanOrEqual(size.height - 64 + 0.5);
      } else {
        expect(app.root).toBe('visible');
      }
    });
    test('Open JSON scrolls into view above the tabs and is hit by its centre and edges', async ({ page }) => {
      await openFair(page);
      const openJson = page.getByTestId('import-json').first();
      await openJson.focus(); // browser-native focus scrolling
      await expect(openJson).toBeFocused();
      const nav = await navBox(page);
      const b = await box(openJson);
      expect(b.top).toBeGreaterThanOrEqual(0);
      expect(b.bottom).toBeLessThanOrEqual(size.phone ? nav.top : size.height);
      expect(b.right).toBeLessThanOrEqual(size.width);
      await expectHitTestable(openJson, 'Open JSON after native focus scroll');
    });

    test('Open JSON opens the file chooser', async ({ page }) => {
      await openFair(page);
      const openJson = page.getByTestId('import-json').first();
      await openJson.scrollIntoViewIfNeeded();
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), openJson.click()]);
      expect(chooser.isMultiple()).toBe(false);
    });

    test('Tab through the toolbar keeps every focused control unobscured', async ({ page }) => {
      await openFair(page);
      const edit = page.getByRole('group', { name: 'Edit' });
      await edit.getByRole('button', { name: 'Undo' }).focus();
      const nav = await navBox(page);
      const seen: string[] = [];
      for (let i = 0; i < 12; i++) {
        const info = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement;
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { name: el.getAttribute('aria-label') ?? (el instanceof HTMLInputElement ? (el.closest('label')?.textContent ?? '') : el.textContent) ?? el.tagName, bottom: r.bottom, top: r.top, inEdit: el.closest('[aria-label="Edit"]') !== null, covered: hit === null || !(hit === el || el.contains(hit)) };
        });
        if (!info.inEdit) break;
        seen.push(info.name);
        expect(info.covered, `${info.name} covered`).toBe(false);
        expect(info.top).toBeGreaterThanOrEqual(0);
        if (size.phone) expect(info.bottom, `${info.name} above tabs`).toBeLessThanOrEqual(nav.top + 0.5);
        await page.keyboard.press('Tab');
      }
      expect(seen[0]).toBe('Undo');
      expect(seen).toContain('Redo');
      expect(seen).toContain('Open JSON ');
      expect(seen.length).toBeGreaterThanOrEqual(8);
    });

    test('Undo and Redo edit the scenario by click and by keyboard', async ({ page }) => {
      await openFair(page);
      const edit = page.getByRole('group', { name: 'Edit' });
      const undo = edit.getByRole('button', { name: 'Undo' });
      const redo = edit.getByRole('button', { name: 'Redo' });
      const columns = page.getByLabel('Columns', { exact: true });
      await columns.scrollIntoViewIfNeeded();
      const before = await columns.inputValue();
      const next = String(Number(before) + 1);
      await columns.fill(next);
      await columns.press('Tab');
      await expect(columns).toHaveValue(next);
      await expect(undo).not.toHaveAttribute('aria-disabled', 'true');
      await expect(edit.getByText('Nothing to undo.')).toHaveCount(0);
      await undo.scrollIntoViewIfNeeded();
      await undo.click();
      await expect(columns).toHaveValue(before);
      await expect(edit.getByText('Nothing to undo.')).toBeVisible();
      await expect(redo).not.toHaveAttribute('aria-disabled', 'true');
      await redo.focus();
      await page.keyboard.press('Enter');
      await expect(columns).toHaveValue(next);
      await expect(edit.getByText('Nothing to redo.')).toBeVisible();
      await expect(redo).toBeFocused();
      await undo.focus();
      await page.keyboard.press('Space');
      await expect(columns).toHaveValue(before);
      await expect(undo).toBeFocused();
    });
  });
}
