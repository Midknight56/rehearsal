import { expect, test, type Page } from '@playwright/test';
import { applyImport, importFile, openFair, readStatus } from './helpers';

// Tester fixes, round 5 (2026-11-24): the bugs of the tester's walk of the deployed app that need a real browser.
// The numbers in the test names are the bug numbers of that report. The unit and component tests are in tests/ui/tester-fixes-r5.test.tsx.

const WORKBOOK = 'public/examples/harbor-hall/harbor-hall.xlsx';
const ARRIVALS = 'public/examples/harbor-hall/arrivals.csv';
const STATIONS = 'public/examples/harbor-hall/stations.csv';
const SHORTER_JSON = 'public/examples/harbor-hall/shorter-route.json';

const screenTab = (page: Page, name: 'Plan' | 'Game view' | 'Compare' | 'Run sheet') =>
  page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name });

async function setTitle(page: Page, title: string): Promise<void> {
  const field = page.getByLabel('Title', { exact: true });
  await field.fill(title);
  await field.press('Enter');
}

test.describe('1 and 2: scenarios made by import', () => {
  test('1 two events imported in two sessions are two saved entries', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Import a spreadsheet or CSV' }).click();
    await importFile(page, WORKBOOK);
    await applyImport(page);
    await setTitle(page, 'Saturday fair');
    await page.getByTestId('save-scenario').click();
    await expect(page.getByRole('status')).toHaveText('Saved "Saturday fair" (1 of 10).');

    await page.goto('/');
    await page.getByRole('button', { name: 'Import a spreadsheet or CSV' }).click();
    await importFile(page, ARRIVALS, 'import-arrivals-csv');
    await importFile(page, STATIONS, 'import-stations-csv');
    await applyImport(page);
    await setTitle(page, 'Sunday fair');
    await page.getByTestId('save-scenario').click();
    await expect(page.getByRole('status')).toHaveText('Saved "Sunday fair" (2 of 10).');

    await page.goto('/');
    await page.getByRole('button', { name: 'Open a saved scenario' }).click();
    const list = page.getByRole('list', { name: 'Saved scenarios' });
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expect(list).toContainText('Saturday fair');
    await expect(list).toContainText('Sunday fair');
  });

  test('2 a scenario opened beside an imported one is a second row on Compare', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Import a spreadsheet or CSV' }).click();
    await importFile(page, WORKBOOK);
    await applyImport(page);
    await screenTab(page, 'Compare').click();
    await expect(page.getByRole('table', { name: 'Scenarios to compare' }).locator('tbody tr')).toHaveCount(1);
    await screenTab(page, 'Plan').click();
    await page.getByTestId('import-json').setInputFiles(SHORTER_JSON);
    await page.getByRole('button', { name: 'Open', exact: true }).click();
    await screenTab(page, 'Compare').click();
    const rows = page.getByRole('table', { name: 'Scenarios to compare' }).locator('tbody tr');
    await expect(rows).toHaveCount(2);
    await expect(page.getByRole('button', { name: /^Baseline: / })).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Candidate: / })).toHaveCount(1);
    await expect(page.getByTestId('run-comparison')).not.toHaveAttribute('aria-disabled', 'true');
  });
});

test.describe('6: browser Back and Forward move between the screens', () => {
  test('6 Back from Compare shows the plan with its unsaved edit, Forward shows Compare', async ({ page }) => {
    await openFair(page);
    await page.getByTestId('scenario-tab-plus-one-checkin').click();
    const count = page.getByLabel('count of doors');
    await count.fill('60');
    await count.press('Enter');
    await screenTab(page, 'Compare').click();
    await expect(page.getByRole('heading', { name: 'Compare scenarios' })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/localhost:4273/);
    await expect(page.getByRole('heading', { name: 'Harbor Hall Community Fair: extra check-in staff' })).toBeVisible();
    await expect(page.getByLabel('count of doors')).toHaveValue('60');
    await expect(screenTab(page, 'Plan')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: 'Harbor Hall Community Fair: extra check-in staff' })).toBeFocused();
    await page.goForward();
    await expect(page.getByRole('heading', { name: 'Compare scenarios' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Compare scenarios' })).toBeFocused();
  });

  test('6 each of Game view, Compare and Run sheet is one step back, in order', async ({ page }) => {
    await openFair(page);
    await screenTab(page, 'Game view').click();
    await expect(screenTab(page, 'Game view')).toHaveAttribute('aria-current', 'page');
    await screenTab(page, 'Compare').click();
    await screenTab(page, 'Run sheet').click();
    await expect(screenTab(page, 'Run sheet')).toHaveAttribute('aria-current', 'page');
    await page.goBack();
    await expect(screenTab(page, 'Compare')).toHaveAttribute('aria-current', 'page');
    await page.goBack();
    await expect(screenTab(page, 'Game view')).toHaveAttribute('aria-current', 'page');
    await page.goBack();
    await expect(screenTab(page, 'Plan')).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: 'Harbor Hall Community Fair: baseline' })).toBeVisible();
  });
});

test.describe('7: choosing the same file again in Import', () => {
  test('7 the inputs are empty when the dialog opens again, and the same file previews and applies', async ({ page }) => {
    await openFair(page);
    await importFile(page, WORKBOOK);
    await applyImport(page);
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Import' });
    for (const id of ['import-arrivals-csv', 'import-stations-csv', 'import-workbook']) {
      expect(await dialog.getByTestId(id).evaluate((el) => (el as HTMLInputElement).files?.length ?? -1), id).toBe(0);
    }
    await expect(dialog.getByText('Choose a file to preview.')).toBeVisible();
    await importFile(page, WORKBOOK);
    await expect(dialog.locator('table').first()).toBeVisible();
    await applyImport(page);
    expect(await readStatus(page)).toMatch(/^Imported /);
  });

  test('7 a cancel event from a file input leaves the dialog open', async ({ page }) => {
    await openFair(page);
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Import' });
    await expect(dialog).toBeVisible();
    // Chromium fires this bubbling event on the input when the file picker is dismissed.
    await dialog.getByTestId('import-workbook').evaluate((el) => el.dispatchEvent(new Event('cancel', { bubbles: true, cancelable: true })));
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
});

test.describe('11: Zoom out on a small screen', () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test('11 Zoom out after Fit never raises the zoom, and the label shows the real range', async ({ page }) => {
    await openFair(page);
    const label = page.getByText(/^Zoom \d+% \(\d+% to \d+%\)$/);
    await page.getByRole('button', { name: 'Fit' }).click();
    const fitted = (await label.textContent()) ?? '';
    const fitPercent = Number(/^Zoom (\d+)%/.exec(fitted)?.[1]);
    expect(fitPercent).toBeLessThan(50);
    expect(fitted).toBe(`Zoom ${fitPercent}% (${fitPercent}% to 400%)`);
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await expect(label).toHaveText(fitted);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    expect(Number(/^Zoom (\d+)%/.exec((await label.textContent()) ?? '')?.[1])).toBeGreaterThan(fitPercent);
    await page.getByRole('button', { name: 'Zoom out' }).click();
    await expect(label).toHaveText(fitted);
  });
});
