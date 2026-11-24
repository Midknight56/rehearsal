import { expect, test, type Page } from '@playwright/test';
import { COMPLETE_TEXT, STALE_TEXT } from '../../src/comparison/labels';
import { openFair, simulate } from './helpers';

test.setTimeout(150_000);

// improve-12: "Try a change" on one imported plan, and the trade-off summary beside Run comparison.
const stored = (page: Page): Promise<string | null> => page.evaluate(() => localStorage.getItem('rehearsal.scenarios.v1'));

/** Moves focus to a control and presses Enter, the way a keyboard user activates it. */
async function press(page: Page, locator: ReturnType<Page['getByRole']>): Promise<void> {
  await locator.focus();
  await page.keyboard.press('Enter');
}

test('try a change: one imported workbook, a copy with 2 check-in servers, 30 paired runs, both plans saved and reopened', async ({ page }) => {
  await page.goto('/');
  await press(page, page.getByRole('button', { name: 'Import a spreadsheet or CSV' }));
  await page.getByTestId('import-workbook').setInputFiles('public/examples/harbor-hall/harbor-hall.xlsx');
  await expect(page.getByRole('dialog', { name: 'Import' }).locator('table').first()).toBeVisible();
  await press(page, page.getByRole('button', { name: 'Apply import' }));
  await expect(page.getByRole('status')).toContainText('Imported');
  await expect(page.getByLabel('servers of checkin')).toHaveValue('1');
  const originalTitle = (await page.getByRole('heading', { level: 1 }).textContent()) as string;

  await press(page, page.getByRole('button', { name: 'Try a change' }));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${originalTitle} (change)`);
  await expect(page.getByRole('button', { name: 'Try a change' })).toBeFocused();
  await expect(page.getByLabel('servers of checkin')).toHaveValue('1');
  await page.getByLabel('servers of checkin').focus();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('2');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('servers of checkin')).toHaveValue('2');

  await press(page, page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Compare', exact: true }));
  await expect(page.getByRole('button', { name: /^Baseline: /i })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Candidate: .*\(change\)$/ })).toHaveCount(1);
  await press(page, page.getByTestId('run-comparison'));
  await expect(page.getByTestId('compare-status')).toHaveText(COMPLETE_TEXT, { timeout: 90_000 });
  await expect(page.getByTestId('metric-card-queueWait.mean').locator('[data-field=runs]')).toContainText('of 30 runs');
  const items = page.getByTestId('change-list').getByRole('listitem');
  await expect(items).toHaveCount(1);
  await expect(items).toHaveText('Station "Check-in desk": servers 1 \u2192 2');

  // Save both plans: the copy is current, then the original.
  await press(page, page.getByRole('group', { name: 'Screen buttons' }).getByRole('button', { name: 'Back to plan' }));
  await press(page, page.getByTestId('save-scenario'));
  await expect(page.getByRole('status')).toContainText(`Saved "${originalTitle} (change)" (1 of 10).`);
  await press(page, page.getByTestId(/^scenario-tab-/).first());
  await expect(page.getByLabel('servers of checkin')).toHaveValue('1');
  await press(page, page.getByTestId('save-scenario'));
  await expect(page.getByRole('status')).toContainText(`Saved "${originalTitle}" (2 of 10).`);
  const raw = JSON.parse((await stored(page)) as string) as { scenarios: { id: string; scenario: { stations: { id: string; servers: number }[] } }[] };
  expect(raw.scenarios).toHaveLength(2);
  expect(raw.scenarios.map((s) => s.scenario.stations.find((x) => x.id === 'checkin')!.servers).sort()).toEqual([1, 2]);

  // The saved list is on the landing screen, which a reload shows; each plan is reopened from it.
  for (const [title, servers] of [[originalTitle, '1'], [`${originalTitle} (change)`, '2']] as const) {
    await page.reload();
    await press(page, page.getByRole('button', { name: 'Open a saved scenario' }));
    await press(page, page.getByRole('button', { name: `Open ${title}`, exact: true }));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page.getByLabel('servers of checkin')).toHaveValue(servers);
  }
});

test('try a change: the Compare screen offers it beside "Pick two different scenarios." when one plan is open', async ({ page }) => {
  await page.goto('/');
  await press(page, page.getByRole('button', { name: 'Import a spreadsheet or CSV' }));
  await page.getByTestId('import-workbook').setInputFiles('public/examples/harbor-hall/harbor-hall.xlsx');
  await expect(page.getByRole('dialog', { name: 'Import' }).locator('table').first()).toBeVisible();
  await press(page, page.getByRole('button', { name: 'Apply import' }));
  await expect(page.getByRole('status')).toContainText('Imported');
  await press(page, page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Compare', exact: true }));
  await expect(page.getByText('Pick two different scenarios.')).toBeVisible();
  await press(page, page.getByRole('button', { name: 'Try a change' }));
  await expect(page.getByText('Pick two different scenarios.')).toHaveCount(0);
  await expect(page.getByTestId('run-comparison')).toBeFocused();
  await expect(page.getByTestId('run-comparison')).not.toHaveAttribute('aria-disabled', 'true');
});

test.describe('trade-off summary at 390 x 844 with reduced motion', () => {
  test.use({ viewport: { width: 390, height: 844 }, contextOptions: { reducedMotion: 'reduce' } });

  async function openCompare(page: Page): Promise<void> {
    await openFair(page);
    await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(page.getByTestId('run-comparison')).toBeVisible();
  }
  async function runPair(page: Page, candidate: string): Promise<void> {
    await page.getByTestId('pick-baseline-baseline').click();
    await page.getByTestId(`pick-candidate-${candidate}`).click();
    // The simulation worker is created on the first run, so it is started once while online. The context goes offline after that and before the comparison.
    await page.getByRole('group', { name: 'Screen buttons' }).getByRole('button', { name: 'Back to plan' }).click();
    await simulate(page);
    await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Compare', exact: true }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.context().setOffline(true);
    await page.getByTestId('run-comparison').click();
    await expect(page.getByTestId('compare-status')).toHaveText(COMPLETE_TEXT, { timeout: 90_000 });
  }
  const row = async (page: Page, key: string): Promise<string[]> => page.getByTestId(`tradeoff-${key}`).getByRole('cell').allTextContents();

  async function expectSummaryInViewport(page: Page): Promise<void> {
    const summary = page.getByTestId('tradeoff-summary');
    await expect(summary).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const box = (await summary.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    // The 64 px tab bar sits over the bottom of the screen at this width; the summary ends above it.
    const bar = (await page.getByRole('navigation', { name: 'Screens' }).boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
    // Before the replay and the long results in document order.
    const order = await page.evaluate(() => {
      const s = document.querySelector('[data-testid="tradeoff-summary"]')!;
      const later = [document.querySelector('[data-testid="compare-headline"]'), document.querySelector('[data-testid="replay-label"]')];
      return later.map((el) => el !== null && Boolean(s.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    expect(order).toEqual([true, true]);
  }

  test('extra desk: queue wait 305.3 to 7.9 seconds, staff hours 2.00 to 2.67, inside the first screen', async ({ page }) => {
    await openCompare(page);
    await runPair(page, 'plus-one-checkin');
    await expectSummaryInViewport(page);
    expect(await row(page, 'queueWait.mean')).toEqual(['305.3 s', '7.9 s']);
    expect(await row(page, 'staffHours')).toEqual(['2.00 h', '2.67 h']);
    await expect(page.getByTestId('tradeoff-summary')).not.toContainText(/better|best/i);
    await expect(page.getByTestId('compare-headline')).toContainText('Mean queue wait drops by 297.4 s.');
    await expect(page.getByTestId('compare-headline-detail')).toHaveText('Lower in 30 of 30 runs.');
  });

  test('shorter route: walking 31.7 to 15.0 seconds, queue wait unchanged, staff hours 2.00 for both, inside the first screen', async ({ page }) => {
    await openCompare(page);
    await runPair(page, 'shorter-route');
    await expectSummaryInViewport(page);
    expect(await row(page, 'walkingTime.mean')).toEqual(['31.7 s', '15.0 s']);
    const [a, b] = await row(page, 'queueWait.mean');
    expect(a).toBe(b);
    expect(await row(page, 'staffHours')).toEqual(['2.00 h', '2.00 h']);
    await expect(page.getByTestId('compare-headline')).toContainText('Mean queue wait does not change.');
  });

  test('an input changed after the run marks the summary as from an older run', async ({ page }) => {
    await openCompare(page);
    await runPair(page, 'plus-one-checkin');
    await page.context().setOffline(false);
    await page.getByRole('group', { name: 'Screen buttons' }).getByRole('button', { name: 'Back to plan' }).click();
    await page.getByTestId('scenario-tab-plus-one-checkin').click();
    await page.getByLabel('servers of checkin').fill('3');
    await page.getByLabel('servers of checkin').press('Enter');
    await page.getByRole('navigation', { name: 'Screens' }).getByRole('button', { name: 'Compare', exact: true }).click();
    const summary = page.getByTestId('tradeoff-summary');
    await expect(summary).toContainText(STALE_TEXT);
    await expect(summary).toContainText('From an older run');
    expect(await row(page, 'staffHours')).toEqual(['2.00 h', '2.67 h']);
  });
});
