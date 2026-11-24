// @vitest-environment jsdom
// improve-12, feature 1: "Try a change" keeps the plan on screen as it is and opens an editable copy beside it.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi, describe, expect, it } from 'vitest';
import type { Comparison } from '../../src/comparison/comparison';
import { runPairedComparison } from '../../src/comparison/runner';
import { COMPLETE_TEXT, STALE_TEXT } from '../../src/comparison/labels';
import { toComparisonSummary } from '../../src/comparison/summary';
import { scenarioHash } from '../../src/domain/hash';
import { SCENARIOS_KEY, type SavedScenario } from '../../src/storage/scenarios';
import { CompareScreen } from '../../src/ui/compare/CompareScreen';
import { ExportControls } from '../../src/ui/compare/ExportControls';
import { openHtmlInNewTab } from '../../src/ui/download';
import { createCompareController, type CompareController } from '../../src/ui/compare/controller';
import { PlanScreen } from '../../src/ui/plan/PlanScreen';
import type { RunController } from '../../src/ui/run/controller';
import { createSavedScenarios } from '../../src/ui/saved';
import type { EditorStore } from '../../src/ui/state/store';
import { createInProcessClient } from '../comparison/helpers/in-process-client';
import { createFakeGameView } from './fakeGameView';
import { harborHall } from './generators';
import { makeStore, renderWith } from './render';

vi.mock('../../src/ui/download', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/ui/download')>();
  return { ...original, openHtmlInNewTab: vi.fn() };
});

class MemoryStorage implements Storage {
  data = new Map<string, string>();
  get length(): number { return this.data.size; }
  clear(): void { this.data.clear(); }
  getItem(key: string): string | null { return this.data.get(key) ?? null; }
  key(index: number): string | null { return [...this.data.keys()][index] ?? null; }
  removeItem(key: string): void { this.data.delete(key); }
  setItem(key: string, value: string): void { this.data.set(key, value); }
}

const runController = (): RunController => ({ start: vi.fn(() => 1), cancel: vi.fn(), activeRunId: () => null });
const compareController = (): CompareController => ({ run: vi.fn(), cancel: vi.fn(), selectReplicate: vi.fn() }) as unknown as CompareController;
const ready = (store: EditorStore): Promise<void> => waitFor(() => expect(store.getState().hashes.every((h) => h !== null)).toBe(true));
const tryChange = (): HTMLElement => screen.getByRole('button', { name: 'Try a change' });

/** One imported plan: the baseline alone in the store, as after one workbook import. */
function onePlan(): EditorStore {
  const { baseline } = harborHall();
  return makeStore([baseline], ['scenario-1']);
}

describe('Try a change: one plan', () => {
  it('opens a copy with the same inputs, its own id, a title that says copy, and picks the original as baseline', async () => {
    const store = onePlan();
    renderWith(store, (s) => <PlanScreen store={s} controller={runController()} />);
    await ready(store);
    const before = store.getState().scenario;
    fireEvent.click(tryChange());
    const state = store.getState();
    expect(state.scenarios).toHaveLength(2);
    expect(state.currentIndex).toBe(1);
    expect(state.scenarios[0]).toBe(before);
    const copy = state.scenarios[1]!;
    expect(copy.id).not.toBe(before.id);
    expect(copy.title).toBe(`${before.title} (change)`);
    expect(state.tabKeys[0]).not.toBe(state.tabKeys[1]);
    expect(state.compare.baselineKey).toBe(state.tabKeys[0]);
    expect(state.compare.candidateKey).toBe(state.tabKeys[1]);
    expect(await scenarioHash(copy)).toBe(await scenarioHash(before));
    expect(state.status).toContain(copy.title);
  });

  it('saves the two plans as two separate saved entries', async () => {
    const store = onePlan();
    const storage = new MemoryStorage();
    const saved = createSavedScenarios(store, storage);
    renderWith(store, (s) => <PlanScreen store={s} controller={runController()} saved={saved} />);
    await ready(store);
    fireEvent.click(tryChange());
    await ready(store);
    expect(await saved.save()).toBe(true);
    act(() => store.dispatch({ type: 'scenario/select-tab', index: 0 }));
    expect(await saved.save()).toBe(true);
    const raw = JSON.parse(storage.getItem(SCENARIOS_KEY) as string) as { scenarios: SavedScenario[] };
    expect(raw.scenarios).toHaveLength(2);
    expect(new Set(raw.scenarios.map((s) => s.id)).size).toBe(2);
    expect(raw.scenarios.map((s) => s.hash)[0]).toBe(raw.scenarios.map((s) => s.hash)[1]);
  });

  it('an edit and its undo in the copy change only the copy', async () => {
    const store = onePlan();
    renderWith(store, (s) => <PlanScreen store={s} controller={runController()} />);
    await ready(store);
    fireEvent.click(tryChange());
    const original = store.getState().scenarios[0]!;
    const copyBefore = store.getState().scenarios[1]!;
    act(() => store.dispatch({ type: 'station/set', id: 'checkin', patch: { servers: 2 } }));
    expect(store.getState().scenarios[1]!.stations.find((s) => s.id === 'checkin')!.servers).toBe(2);
    expect(store.getState().scenarios[0]).toBe(original);
    expect(store.getState().past[0]).toEqual([]);
    act(() => store.dispatch({ type: 'undo' }));
    expect(store.getState().scenarios[1]!.stations).toEqual(copyBefore.stations);
    expect(store.getState().scenarios[0]).toBe(original);
    expect(store.getState().past[0]).toEqual([]);
  });

  it('is offered on the Compare screen beside "Pick two different scenarios." when one plan is open', async () => {
    const store = onePlan();
    act(() => store.dispatch({ type: 'screen/set', screen: 'compare' }));
    renderWith(store, (s) => <CompareScreen store={s} controller={compareController()} storage={new MemoryStorage()} />);
    expect(screen.getByText('Pick two different scenarios.')).toBeTruthy();
    fireEvent.click(tryChange());
    const state = store.getState();
    expect(state.scenarios).toHaveLength(2);
    expect(state.currentIndex).toBe(1);
    expect(state.compare.baselineKey).toBe(state.tabKeys[0]);
    expect(state.compare.candidateKey).toBe(state.tabKeys[1]);
    expect(state.screen).toBe('compare');
    expect(screen.queryByText('Pick two different scenarios.')).toBeNull();
  });
});

describe('Try a change: three plans are open', () => {
  function threeWithEdits(): EditorStore {
    const store = makeStore();
    act(() => store.dispatch({ type: 'cohort/set', id: 'doors', patch: { count: 111 } }));
    act(() => store.dispatch({ type: 'scenario/select-tab', index: 1 }));
    act(() => store.dispatch({ type: 'cohort/set', id: 'doors', patch: { count: 112 } }));
    act(() => store.dispatch({ type: 'scenario/select-tab', index: 2 }));
    act(() => store.dispatch({ type: 'cohort/set', id: 'doors', patch: { count: 113 } }));
    act(() => store.dispatch({ type: 'scenario/select-tab', index: 0 }));
    return store;
  }

  it('asks first, and Cancel leaves all three plans, their edits and their undo history untouched', async () => {
    const store = threeWithEdits();
    renderWith(store, (s) => <PlanScreen store={s} controller={runController()} />);
    const before = store.getState();
    fireEvent.click(tryChange());
    const group = screen.getByRole('group', { name: 'Confirm try a change' });
    expect(group.textContent).toContain('Replace');
    expect(group.textContent).toContain('Unsaved edits in it will be lost.');
    fireEvent.click(within(group).getByRole('button', { name: 'Cancel' }));
    const after = store.getState();
    expect(screen.queryByRole('group', { name: 'Confirm try a change' })).toBeNull();
    expect(after.scenarios).toEqual(before.scenarios);
    expect(after.tabKeys).toEqual(before.tabKeys);
    expect(after.past).toEqual(before.past);
    expect(after.currentIndex).toBe(0);
    expect(after.scenarios.map((s) => s.cohorts[0]!.count)).toEqual([111, 112, 113]);
    expect(document.activeElement).toBe(tryChange());
  });

  it('on Replace the copy takes another tab, never the plan it was made from', async () => {
    const store = threeWithEdits();
    renderWith(store, (s) => <PlanScreen store={s} controller={runController()} />);
    const before = store.getState();
    fireEvent.click(tryChange());
    fireEvent.click(within(screen.getByRole('group', { name: 'Confirm try a change' })).getByRole('button', { name: 'Replace' }));
    const after = store.getState();
    expect(after.scenarios).toHaveLength(3);
    expect(after.scenarios[0]).toBe(before.scenarios[0]);
    expect(after.scenarios[0]!.cohorts[0]!.count).toBe(111);
    expect(after.past[0]).toEqual(before.past[0]);
    expect(after.currentIndex).toBe(2);
    expect(after.scenario.title).toBe(`${before.scenarios[0]!.title} (change)`);
    expect(after.scenario.cohorts[0]!.count).toBe(111);
    expect(after.past[2]).toEqual([]);
    expect(after.compare.baselineKey).toBe(after.tabKeys[0]);
    expect(after.compare.candidateKey).toBe(after.tabKeys[2]);
    expect(new Set(after.tabKeys).size).toBe(3);
    expect(new Set(after.scenarios.map((s) => s.id)).size).toBe(3);
  });
});

// improve-12, feature 2: the trade-off summary beside Run comparison.
describe('Trade-off summary beside Run comparison', () => {
  async function mountCompare(): Promise<EditorStore> {
    const store = makeStore();
    const controller = createCompareController(createInProcessClient(), store);
    const view = createFakeGameView();
    await ready(store);
    act(() => store.dispatch({ type: 'screen/set', screen: 'compare' }));
    renderWith(store, (s) => (
      <CompareScreen store={s} controller={controller} storage={new MemoryStorage()} createView={async () => ({ ok: true as const, handle: view })} />
    ));
    return store;
  }
  const runPair = async (candidate: string): Promise<void> => {
    fireEvent.click(screen.getByTestId('pick-baseline-baseline'));
    fireEvent.click(screen.getByTestId(`pick-candidate-${candidate}`));
    fireEvent.click(screen.getByTestId('run-comparison'));
    await waitFor(() => expect(screen.getByTestId('compare-status').textContent).toBe(COMPLETE_TEXT), { timeout: 60_000 });
  };
  const cells = (key: string): string[] => within(screen.getByTestId(`tradeoff-${key}`)).getAllByRole('cell').map((c) => c.textContent ?? '');

  it('is absent before a run', async () => {
    await mountCompare();
    expect(screen.queryByTestId('tradeoff-summary')).toBeNull();
  });

  it('extra desk: three rows from the comparison, before the replay, with no verdict words', async () => {
    const store = await mountCompare();
    await runPair('plus-one-checkin');
    const box = screen.getByTestId('tradeoff-summary');
    const rows = within(box).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    const metrics = store.getState().compare.comparison!.metrics;
    const mean = (key: string, side: 'baselineMean' | 'candidateMean'): number => metrics.find((m) => m.key === key)![side]!;
    expect(cells('queueWait.mean')).toEqual([`${(mean('queueWait.mean', 'baselineMean') / 1000).toFixed(1)} s`, `${(mean('queueWait.mean', 'candidateMean') / 1000).toFixed(1)} s`]);
    expect(cells('queueWait.mean')).toEqual(['305.3 s', '7.9 s']);
    expect(cells('staffHours')).toEqual(['2.00 h', '2.67 h']);
    expect(within(screen.getByTestId('tradeoff-staffHours')).getByRole('rowheader').textContent).toBe('Staff hours');
    expect(box.textContent).toContain('total time across all staff');
    expect(box.textContent).not.toMatch(/better|best|worse|improv|optimal|recommend|safe/i);
    expect(box.textContent).not.toContain(STALE_TEXT);
    const replay = await screen.findByRole('heading', { name: 'Game view' });
    expect(box.compareDocumentPosition(replay) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.compareDocumentPosition(screen.getByTestId('compare-headline')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('run-comparison').compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  }, 90_000);

  it('shorter route: walking falls, mean queue wait is unchanged, staff hours match', async () => {
    await mountCompare();
    await runPair('shorter-route');
    expect(cells('walkingTime.mean')).toEqual(['31.7 s', '15.0 s']);
    const [a, b] = cells('queueWait.mean');
    expect(a).toBe(b);
    expect(cells('staffHours')).toEqual(['2.00 h', '2.00 h']);
    expect(screen.getByTestId('compare-headline').textContent).toContain('Mean queue wait does not change.');
  }, 90_000);

  it('is marked as from an older run once an input changes, and keeps its numbers', async () => {
    const store = await mountCompare();
    await runPair('plus-one-checkin');
    act(() => store.dispatch({ type: 'scenario/select-tab', index: 1 }));
    act(() => store.dispatch({ type: 'station/set', id: 'checkin', patch: { servers: 3 } }));
    await waitFor(() => expect(within(screen.getByTestId('tradeoff-summary')).getByText(STALE_TEXT)).toBeTruthy());
    expect(within(screen.getByTestId('tradeoff-summary')).getByText(/from an older run/i)).toBeTruthy();
    expect(cells('staffHours')).toEqual(['2.00 h', '2.67 h']);
  }, 90_000);

  it('reads n/a for a missing value', async () => {
    const store = await mountCompare();
    await runPair('plus-one-checkin');
    const summary = toComparisonSummary(store.getState().compare.comparison!);
    const cut = { ...summary, metrics: summary.metrics.map((m) => (m.key === 'walkingTime.mean' ? { ...m, baselineMean: null } : m)) };
    act(() => store.dispatch({ type: 'compare/restore', summary: cut }));
    expect(cells('walkingTime.mean')[0]).toBe('n/a');
  }, 90_000);
});

// improve-12, feature 3: one run sheet button per compared plan on Compare.
describe('Run sheet for each plan on Compare', () => {
  const serversLine = (html: string): string => (/\((\d+) servers over/.exec(html) ?? [])[1] ?? 'missing';
  const totalServers = (s: { stations: { servers: number }[] }): number => s.stations.reduce((n, st) => n + st.servers, 0);
  async function compared(): Promise<{ store: EditorStore; comparison: Comparison }> {
    const { baseline, plusOne } = harborHall();
    const outcome = await runPairedComparison(createInProcessClient(), baseline, plusOne).done;
    if (outcome.status !== 'complete') throw new Error('comparison did not complete');
    const store = makeStore();
    await ready(store);
    act(() => store.dispatch({ type: 'compare/complete', comparison: outcome.comparison }));
    return { store, comparison: outcome.comparison };
  }
  const lastHtml = (): string => vi.mocked(openHtmlInNewTab).mock.calls.at(-1)![0];

  it('(a) each button prints its own plan, whatever tab is current', async () => {
    const { store, comparison } = await compared();
    const { baseline, plusOne } = harborHall();
    expect(totalServers(plusOne)).toBe(totalServers(baseline) + 1);
    for (const index of [0, 2]) {
      act(() => store.dispatch({ type: 'scenario/select-tab', index }));
      vi.mocked(openHtmlInNewTab).mockClear();
      renderWith(store, (s) => <ExportControls store={s} />);
      fireEvent.click(screen.getByTestId('open-run-sheet-candidate'));
      await waitFor(() => expect(openHtmlInNewTab).toHaveBeenCalledTimes(1));
      expect(serversLine(lastHtml())).toBe(String(totalServers(plusOne)));
      expect(lastHtml()).toContain(comparison.candidate.scenarioHash);
      expect(lastHtml()).toContain('Results: none');
      fireEvent.click(screen.getByTestId('open-run-sheet'));
      await waitFor(() => expect(openHtmlInNewTab).toHaveBeenCalledTimes(2));
      expect(serversLine(lastHtml())).toBe(String(totalServers(baseline)));
      expect(lastHtml()).toContain(comparison.baseline.scenarioHash);
      cleanup();
    }
  }, 90_000);

  it('(b) a restored comparison without its plans open refuses to print and says to run again', async () => {
    const { comparison } = await compared();
    const { baseline, shorter } = harborHall();
    const store = makeStore([baseline, shorter], ['baseline', 'shorter-route']);
    await ready(store);
    act(() => store.dispatch({ type: 'compare/restore', summary: toComparisonSummary(comparison) }));
    vi.mocked(openHtmlInNewTab).mockClear();
    renderWith(store, (s) => <ExportControls store={s} />);
    fireEvent.click(screen.getByTestId('open-run-sheet-candidate'));
    await waitFor(() => expect(store.getState().status).toContain('Run the comparison again first'));
    expect(openHtmlInNewTab).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('open-run-sheet'));
    await waitFor(() => expect(openHtmlInNewTab).toHaveBeenCalledTimes(1));
    expect(lastHtml()).toContain(comparison.baseline.scenarioHash);
  }, 90_000);

  it('(b2) an open plan whose hash differs from the comparison does not print', async () => {
    const { store } = await compared();
    act(() => store.dispatch({ type: 'scenario/select-tab', index: 1 }));
    act(() => store.dispatch({ type: 'station/set', id: 'checkin', patch: { servers: 3 } }));
    await waitFor(() => expect(store.getState().hashes[1]).not.toBeNull());
    vi.mocked(openHtmlInNewTab).mockClear();
    renderWith(store, (s) => <ExportControls store={s} />);
    fireEvent.click(screen.getByTestId('open-run-sheet-candidate'));
    await waitFor(() => expect(store.getState().status).toContain('Run the comparison again first'));
    expect(openHtmlInNewTab).not.toHaveBeenCalled();
  }, 90_000);

  it('(c) each button name includes its plan title', async () => {
    const { store, comparison } = await compared();
    renderWith(store, (s) => <ExportControls store={s} />);
    expect(screen.getByTestId('open-run-sheet').textContent).toBe(`Open run sheet: ${comparison.baseline.title}`);
    expect(screen.getByRole('button', { name: `Open run sheet: ${comparison.candidate.title}` })).toBe(screen.getByTestId('open-run-sheet-candidate'));
    expect(comparison.baseline.title).not.toBe(comparison.candidate.title);
  }, 90_000);
});
