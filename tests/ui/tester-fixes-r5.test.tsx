// @vitest-environment jsdom
// Tester fixes, round 5 (2026-11-24): component, store and unit tests for the twelve bugs of the tester's walk of the deployed app.
// docs/kiro-log.md names the row. Each describe block is one bug; the number is the bug's number in that report.
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { COMPLETE_TEXT, progressText } from '../../src/comparison/labels';
import { REPLICATIONS } from '../../src/comparison/replications';
import { runPairedComparison } from '../../src/comparison/runner';
import { SAVED_SCENARIO_LIMIT } from '../../src/comparison/summary';
import { scenarioHash } from '../../src/domain/hash';
import type { Scenario } from '../../src/domain/scenario';
import { SCENARIOS_KEY, type SavedScenario } from '../../src/storage/scenarios';
import { ASSUMPTIONS, LIMITS_TEXT, NOT_A_FORECAST } from '../../src/exports/assumptions-text';
import { renderComparisonHtml } from '../../src/exports/printable-comparison';
import { simulate } from '../../src/simulation/simulate';
import { CompareScreen } from '../../src/ui/compare/CompareScreen';
import { createCompareController } from '../../src/ui/compare/controller';
import { FloorPlan } from '../../src/ui/floorplan/FloorPlan';
import { installHistory } from '../../src/ui/history';
import { ImportDialog } from '../../src/ui/import/ImportDialog';
import { OpenJson } from '../../src/ui/import/OpenJson';
import { PrintScreen } from '../../src/ui/print/PrintScreen';
import { resultsLine } from '../../src/ui/print/resultsLine';
import { downloadText } from '../../src/ui/download';
import { PlanScreen } from '../../src/ui/plan/PlanScreen';
import { invalidFields, resetInvalidFieldsForTest } from '../../src/ui/plan/invalidFields';
import type { RunController } from '../../src/ui/run/controller';
import { createSavedScenarios } from '../../src/ui/saved';
import { summarizeResult } from '../../src/ui/run/RunResultCard';
import type { EditorStore } from '../../src/ui/state/store';
import { createInProcessClient } from '../comparison/helpers/in-process-client';
import { createFakeGameView } from './fakeGameView';
import { harborHall } from './generators';
import { makeLandingStore, makeStore, renderWith } from './render';

vi.mock('../../src/ui/download', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/ui/download')>();
  return { ...original, downloadText: vi.fn(), downloadBytes: vi.fn() };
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

const ready = (store: EditorStore): Promise<void> => waitFor(() => expect(store.getState().hashes.every((h) => h !== null)).toBe(true));
const savedIds = (storage: MemoryStorage): string[] => (JSON.parse(storage.getItem(SCENARIOS_KEY) ?? '{"scenarios":[]}') as { scenarios: SavedScenario[] }).scenarios.map((s) => s.id).sort();

/** What an import produces on a store: the Harbor Hall plan carried by the current scenario, so it keeps the current id. */
function importedCandidate(store: EditorStore, title: string, source: Scenario = harborHall().baseline): Scenario {
  return { ...store.getState().scenario, title, stations: source.stations, cohorts: source.cohorts, layout: source.layout, baseSeed: source.baseSeed, horizonMs: source.horizonMs };
}

describe('R5-1 two imported events stay two saved entries', () => {
  it('keeps both when two imports are saved in two sessions on the same storage', async () => {
    const storage = new MemoryStorage();
    const session = async (title: string): Promise<string> => {
      const store = makeLandingStore();
      const saved = createSavedScenarios(store, storage);
      saved.refresh();
      act(() => store.dispatch({ type: 'import/apply', candidate: importedCandidate(store, title), sources: ['fair.xlsx'] }));
      await waitFor(() => expect(store.getState().hash).not.toBeNull());
      expect(await saved.save()).toBe(true);
      return store.getState().status;
    };
    expect(await session('Saturday fair')).toBe(`Saved "Saturday fair" (1 of ${SAVED_SCENARIO_LIMIT}).`);
    expect(await session('Sunday fair')).toBe(`Saved "Sunday fair" (2 of ${SAVED_SCENARIO_LIMIT}).`);
    expect(savedIds(storage)).toHaveLength(2);
    expect(new Set(savedIds(storage)).size).toBe(2);
  });

  it('saving the same scenario again updates its own entry', async () => {
    const storage = new MemoryStorage();
    const store = makeLandingStore();
    const saved = createSavedScenarios(store, storage);
    saved.refresh();
    act(() => store.dispatch({ type: 'import/apply', candidate: importedCandidate(store, 'Saturday fair'), sources: ['fair.xlsx'] }));
    await waitFor(() => expect(store.getState().hash).not.toBeNull());
    await saved.save();
    act(() => store.dispatch({ type: 'settings/set', patch: { title: 'Saturday fair, edited' } }));
    await saved.save();
    expect(store.getState().status).toBe(`Saved "Saturday fair, edited" (1 of ${SAVED_SCENARIO_LIMIT}).`);
    expect(savedIds(storage)).toHaveLength(1);
  });

  it('gives an opened file whose id belongs to a different saved scenario a fresh id', async () => {
    const storage = new MemoryStorage();
    const first = makeStore([harborHall().baseline], ['baseline']);
    const savedFirst = createSavedScenarios(first, storage);
    await ready(first);
    await savedFirst.save();
    // A second scenario with the same id and different content, opened from a file in a new session.
    const other = { ...harborHall().shorter, id: harborHall().baseline.id };
    const store = makeLandingStore();
    const saved = createSavedScenarios(store, storage);
    saved.refresh();
    const otherHash = await scenarioHash(other);
    act(() => store.dispatch({ type: 'scenario/open', scenario: other, hash: otherHash }));
    expect(store.getState().scenario.id).not.toBe(harborHall().baseline.id);
    await waitFor(() => expect(store.getState().hash).not.toBeNull());
    await saved.save();
    expect(savedIds(storage)).toHaveLength(2);
  });

  it('keeps the id of a saved scenario opened again and of the bundled examples', async () => {
    const storage = new MemoryStorage();
    const first = makeStore([harborHall().baseline], ['baseline']);
    const savedFirst = createSavedScenarios(first, storage);
    await ready(first);
    await savedFirst.save();
    const store = makeLandingStore();
    const saved = createSavedScenarios(store, storage);
    saved.refresh();
    expect(saved.open(harborHall().baseline.id)).toBe(true);
    expect(store.getState().scenario.id).toBe(harborHall().baseline.id);
    const fair = makeStore();
    expect(fair.getState().scenarios.map((s) => s.id)).toEqual(['harbor-hall-baseline', 'harbor-hall-plus-one-checkin', 'harbor-hall-shorter-route']);
  });
});

describe('R5-2 a second scenario becomes a second tab', () => {
  const afterFirstImport = async (): Promise<EditorStore> => {
    const store = makeLandingStore();
    act(() => store.dispatch({ type: 'import/apply', candidate: importedCandidate(store, 'First event'), sources: ['fair.xlsx'] }));
    await waitFor(() => expect(store.getState().hash).not.toBeNull());
    return store;
  };

  it('keeps the first scenario and adds the opened one, with a different baseline and candidate on Compare', async () => {
    const store = await afterFirstImport();
    act(() => store.dispatch({ type: 'screen/set', screen: 'compare' }));
    expect(store.getState().scenarios).toHaveLength(1);
    act(() => store.dispatch({ type: 'screen/set', screen: 'plan' }));
    act(() => store.dispatch({ type: 'scenario/open', scenario: harborHall().shorter }));
    act(() => store.dispatch({ type: 'screen/set', screen: 'compare' }));
    const s = store.getState();
    expect(s.scenarios.map((x) => x.title)).toEqual(['First event', harborHall().shorter.title]);
    expect(s.tabKeys).toHaveLength(2);
    expect(new Set(s.tabKeys).size).toBe(2);
    expect(s.compare.baselineKey).not.toBeNull();
    expect(s.compare.candidateKey).not.toBeNull();
    expect(s.compare.baselineKey).not.toBe(s.compare.candidateKey);
    expect(s.currentIndex).toBe(1);
  });

  it('does not duplicate a scenario opened again with the same id and hash', async () => {
    const store = await afterFirstImport();
    act(() => store.dispatch({ type: 'scenario/open', scenario: harborHall().shorter }));
    act(() => store.dispatch({ type: 'scenario/open', scenario: harborHall().shorter }));
    expect(store.getState().scenarios).toHaveLength(2);
    act(() => store.dispatch({ type: 'scenario/open', scenario: harborHall().plusOne }));
    expect(store.getState().scenarios).toHaveLength(3);
    // The tab limit is the three tabs of the community fair: a fourth scenario replaces the current tab.
    act(() => store.dispatch({ type: 'scenario/open', scenario: harborHall().baseline }));
    expect(store.getState().scenarios).toHaveLength(3);
    expect(store.getState().scenario.title).toBe(harborHall().baseline.title);
  });

  it('adds the file chosen in Open JSON as a tab when one scenario is open', async () => {
    const store = await afterFirstImport();
    renderWith(store, (s) => <OpenJson store={s} label="Open JSON" />);
    const input = screen.getByTestId('import-json') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [new File([JSON.stringify(harborHall().shorter)], 'shorter.json', { type: 'application/json' })], configurable: true });
    fireEvent.change(input);
    await screen.findByText(/hash [0-9a-f]{8}, model 0\.1\.0$/);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(store.getState().scenarios).toHaveLength(2));
  });
});

describe('R5-3 Longest line is the largest single line', () => {
  it('reads the largest maxQueueLength over the stations, not the sum of all queues', () => {
    const { baseline } = harborHall();
    const scenario: Scenario = {
      ...baseline,
      id: 'two-desks',
      stations: [
        { id: 'deskA', label: 'Desk A', cell: [3, 3], servers: 1, service: { kind: 'constant', seconds: 60 } },
        { id: 'deskB', label: 'Desk B', cell: [3, 5], servers: 1, service: { kind: 'constant', seconds: 60 } },
      ],
      cohorts: [
        { id: 'a', startMs: 0, endMs: 1, count: 4, arrivals: 'even', route: ['deskA'] },
        { id: 'b', startMs: 0, endMs: 1, count: 4, arrivals: 'even', route: ['deskB'] },
      ],
    };
    const result = simulate(scenario, 0, { trace: false, scenarioHash: 'x' });
    expect(result.metrics.stations.map((s) => s.maxQueueLength.value)).toEqual([3, 3]);
    expect(result.metrics.queues.maxLength.value).toBe(6);
    expect(summarizeResult(result, (id) => id).longestLine).toBe('3 people');
  });

  it('shows n/a when no station has a defined longest line, and the largest one of the others otherwise', () => {
    const { baseline } = harborHall();
    const result = simulate(baseline, 0, { trace: false, scenarioHash: 'x' });
    const undef = { ...result, metrics: { ...result.metrics, stations: result.metrics.stations.map((s) => ({ ...s, maxQueueLength: { ...s.maxQueueLength, value: null } })) } };
    expect(summarizeResult(undef, (id) => id).longestLine).toBe('n/a');
    const some = { ...result, metrics: { ...result.metrics, stations: result.metrics.stations.map((s, i) => (i === 0 ? { ...s, maxQueueLength: { ...s.maxQueueLength, value: null } } : s)) } };
    const rest = Math.max(...result.metrics.stations.slice(1).map((s) => s.maxQueueLength.value ?? 0));
    expect(summarizeResult(some, (id) => id).longestLine).toBe(`${rest} people`);
  });
});

describe('R5-4 the paired runs do not claim the same guests when the guests differ', () => {
  const mountCompare = async (candidate: Scenario): Promise<void> => {
    const { baseline, shorter } = harborHall();
    const store = makeStore([baseline, candidate, shorter], ['baseline', 'plus-one-checkin', 'shorter-route']);
    const controller = createCompareController(createInProcessClient(), store);
    const view = createFakeGameView();
    await ready(store);
    act(() => store.dispatch({ type: 'screen/set', screen: 'compare' }));
    renderWith(store, (s) => <CompareScreen store={s} controller={controller} storage={new MemoryStorage()} createView={async () => ({ ok: true as const, handle: view })} />);
    fireEvent.click(screen.getByTestId('run-comparison'));
    await waitFor(() => expect(screen.getByTestId('compare-status').textContent).toBe(COMPLETE_TEXT), { timeout: 60_000 });
  };

  it('says same random draws and different arrivals when the doors count is 60 against 120', async () => {
    const { plusOne } = harborHall();
    await mountCompare({ ...plusOne, cohorts: plusOne.cohorts.map((c) => (c.id === 'doors' ? { ...c, count: 60 } : c)) });
    expect(screen.getByTestId('slope-chart').querySelector('figcaption')?.textContent).toMatch(/^\d+ paired runs, same random draws, different arrivals$/);
    const help = screen.getByRole('list', { name: 'How to read this comparison' }).textContent ?? '';
    expect(help).toContain('different arrivals');
    expect(help).toContain('different number of people');
    expect(help).not.toContain('the same simulated attendees');
  }, 90_000);

  it('keeps the existing words when the cohorts are identical', async () => {
    await mountCompare(harborHall().plusOne);
    expect(screen.getByTestId('slope-chart').querySelector('figcaption')?.textContent).toMatch(/^\d+ paired runs, same guests in both$/);
    expect(screen.getByRole('list', { name: 'How to read this comparison' }).textContent).toContain('the same simulated attendees and the same random draws');
  }, 90_000);
});

const fakeController = (): RunController => ({ start: vi.fn(() => 1), cancel: vi.fn(), activeRunId: () => null });

describe('R5-5 a refused draft stays with its own scenario tab', () => {
  it('shows the other tab its own value with no error, and Simulate runs there', async () => {
    resetInvalidFieldsForTest();
    const store = makeStore();
    await ready(store);
    const controller = fakeController();
    const saved = createSavedScenarios(store, new MemoryStorage());
    renderWith(store, (s) => <PlanScreen store={s} controller={controller} saved={saved} />);
    fireEvent.click(screen.getByTestId('scenario-tab-shorter-route'));
    const count = screen.getByLabelText('count of doors') as HTMLInputElement;
    fireEvent.change(count, { target: { value: 'oops' } });
    fireEvent.keyDown(count, { key: 'Enter' });
    expect(document.querySelector('.field-error')?.textContent).toContain('whole number');
    expect(invalidFields()).toHaveLength(1);

    fireEvent.click(screen.getByTestId('scenario-tab-plus-one-checkin'));
    expect((screen.getByLabelText('count of doors') as HTMLInputElement).value).toBe('120');
    expect(document.querySelector('.field-error')).toBeNull();
    expect(invalidFields()).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Simulate' }));
    await waitFor(() => expect(controller.start).toHaveBeenCalledTimes(1));
    expect(store.getState().run.status).not.toBe('blocked');
  });
});

describe('R5-8 Save does not report success while a field shows a refused value', () => {
  it('saves nothing and names the field, then saves once the field is corrected', async () => {
    resetInvalidFieldsForTest();
    const store = makeStore();
    await ready(store);
    const storage = new MemoryStorage();
    const saved = createSavedScenarios(store, storage);
    renderWith(store, (s) => <PlanScreen store={s} controller={fakeController()} saved={saved} />);
    const servers = screen.getByLabelText('servers of checkin') as HTMLInputElement;
    fireEvent.change(servers, { target: { value: '0' } });
    fireEvent.keyDown(servers, { key: 'Enter' });
    expect(servers.value).toBe('0');
    fireEvent.click(screen.getByTestId('save-scenario'));
    await waitFor(() => expect(store.getState().status).toMatch(/^Not saved: servers of checkin /));
    expect(store.getState().status).toContain('Correct it first');
    expect(storage.getItem(SCENARIOS_KEY)).toBeNull();
    expect(store.getState().status).not.toMatch(/^Saved/);

    fireEvent.change(servers, { target: { value: '3' } });
    fireEvent.keyDown(servers, { key: 'Enter' });
    fireEvent.click(screen.getByTestId('save-scenario'));
    await waitFor(() => expect(store.getState().status).toMatch(/^Saved "/));
    expect(savedIds(storage)).toHaveLength(1);
  });
});

describe('R5-9 the model limits show on Compare and in the printable comparison', () => {
  it('shows all eight assumption sentences, the limits and the not a forecast line beside the Compare results', async () => {
    const { baseline, plusOne, shorter } = harborHall();
    const store = makeStore([baseline, plusOne, shorter], ['baseline', 'plus-one-checkin', 'shorter-route']);
    const controller = createCompareController(createInProcessClient(), store);
    await ready(store);
    act(() => store.dispatch({ type: 'screen/set', screen: 'compare' }));
    renderWith(store, (s) => <CompareScreen store={s} controller={controller} storage={new MemoryStorage()} createView={async () => ({ ok: true as const, handle: createFakeGameView() })} />);
    expect(screen.queryByRole('region', { name: 'Assumptions and limits' })).toBeNull();
    fireEvent.click(screen.getByTestId('run-comparison'));
    await waitFor(() => expect(screen.getByTestId('compare-status').textContent).toBe(COMPLETE_TEXT), { timeout: 60_000 });
    const region = screen.getByRole('region', { name: 'Assumptions and limits' });
    expect(ASSUMPTIONS).toHaveLength(8);
    for (const line of ASSUMPTIONS) expect(region.textContent).toContain(line);
    expect(region.textContent).toContain(LIMITS_TEXT);
    expect(region.textContent).toContain(NOT_A_FORECAST);

    const comparison = store.getState().compare.comparison;
    expect(comparison).not.toBeNull();
    const html = renderComparisonHtml(comparison!, { generatedAt: '2026-11-24T10:00:00.000Z' });
    for (const line of ASSUMPTIONS) expect(html).toContain(line);
    expect(html).toContain(LIMITS_TEXT);
  }, 90_000);
});

describe('R5-10 Save as HTML keeps the Results line of the run sheet', () => {
  it('writes the Results line of a run into the saved file, as the screen shows it', async () => {
    vi.mocked(downloadText).mockClear();
    const store = makeStore();
    await ready(store);
    const snapshot = store.getState().scenario;
    const hash = await scenarioHash(snapshot);
    act(() => store.dispatch({ type: 'run/result', runId: 1, tabIndex: 0, result: simulate(snapshot, 0, { trace: false, scenarioHash: hash }), snapshot, hash }));
    renderWith(store, (s) => <PrintScreen store={s} />);
    const onScreen = screen.getByTestId('run-sheet-results').textContent ?? '';
    expect(onScreen).toMatch(/^Results: replication 0, /);
    expect(onScreen).toBe(resultsLine(store.getState(), 0));
    fireEvent.click(screen.getByRole('button', { name: 'Save as HTML' }));
    const text = (vi.mocked(downloadText).mock.calls[0] as [string, string, string])[1];
    expect(text).toContain(onScreen);
  });

  it('writes the none line when nothing has run', async () => {
    vi.mocked(downloadText).mockClear();
    const store = makeStore();
    await ready(store);
    renderWith(store, (s) => <PrintScreen store={s} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save as HTML' }));
    expect((vi.mocked(downloadText).mock.calls[0] as [string, string, string])[1]).toContain('Results: none (no run needed for this sheet).');
  });
});

describe('R5-12 the running status counts paired runs, in one unit', () => {
  it('words the running status as paired runs', () => {
    expect(progressText(4, REPLICATIONS)).toBe(`Running paired runs: 4 of ${REPLICATIONS}`);
  });

  it('reports completed pairs from 0 to the pair count, never the replay runs, and leaves the results unchanged', async () => {
    const { baseline, plusOne } = harborHall();
    const progress: [number, number][] = [];
    const outcome = await runPairedComparison(createInProcessClient(), baseline, plusOne, { onProgress: (done, total) => progress.push([done, total]) }).done;
    expect(progress[0]).toEqual([0, REPLICATIONS]);
    expect(progress.at(-1)).toEqual([REPLICATIONS, REPLICATIONS]);
    expect(progress.every(([, total]) => total === REPLICATIONS)).toBe(true);
    expect(progress.every(([done], i) => i === 0 || done >= (progress[i - 1] as [number, number])[0])).toBe(true);
    expect(Math.max(...progress.map(([done]) => done))).toBe(REPLICATIONS);
    if (outcome.status !== 'complete') throw new Error('the comparison did not complete');
    const metric = outcome.comparison.metrics.find((m) => m.key === 'queueWait.mean');
    expect(((metric?.meanChange ?? 0) / 1000).toFixed(1)).toBe('-297.4');
    expect(metric?.improved).toBe(REPLICATIONS);
  }, 60_000);

  it('shows the paired runs wording on the Compare screen while it runs, and the finished text after', async () => {
    const { baseline, plusOne, shorter } = harborHall();
    const store = makeStore([baseline, plusOne, shorter], ['baseline', 'plus-one-checkin', 'shorter-route']);
    const controller = createCompareController(createInProcessClient({ delayMs: 1 }), store);
    await ready(store);
    act(() => store.dispatch({ type: 'screen/set', screen: 'compare' }));
    renderWith(store, (s) => <CompareScreen store={s} controller={controller} storage={new MemoryStorage()} createView={async () => ({ ok: true as const, handle: createFakeGameView() })} />);
    fireEvent.click(screen.getByTestId('run-comparison'));
    await waitFor(() => expect(screen.getByTestId('compare-status').textContent).toMatch(new RegExp(`^Running paired runs: \\d+ of ${REPLICATIONS}$`)));
    await waitFor(() => expect(screen.getByTestId('compare-status').textContent).toBe(COMPLETE_TEXT), { timeout: 60_000 });
  }, 90_000);
});

describe('R5-7 a cancel event from a file input does not close the Import dialog', () => {
  it('keeps the dialog open for a cancel that bubbles from a file input, and closes it for the dialog own cancel', () => {
    const store = makeStore();
    renderWith(store, (s) => <ImportDialog store={s} />);
    act(() => store.dispatch({ type: 'import/open' }));
    expect(store.getState().importDialog.open).toBe(true);
    for (const id of ['import-arrivals-csv', 'import-stations-csv', 'import-workbook']) {
      fireEvent(screen.getByTestId(id), new Event('cancel', { bubbles: true, cancelable: true }));
      expect(store.getState().importDialog.open, `a cancel from ${id}`).toBe(true);
    }
    // Escape cancels the dialog itself: that still closes it.
    fireEvent(document.querySelector('dialog') as HTMLDialogElement, new Event('cancel', { bubbles: false, cancelable: true }));
    expect(store.getState().importDialog.open).toBe(false);
  });
});

describe('R5-11 Zoom out never makes the floor plan bigger', () => {
  const zoomText = (): string => screen.getByText(/^Zoom \d+%/).textContent ?? '';
  const withNarrowWrapper = (px: number, body: () => void): void => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth');
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get() { return (this as HTMLElement).classList.contains('floorplan-wrapper') ? px : 0; } });
    try {
      body();
    } finally {
      if (original === undefined) delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
      else Object.defineProperty(HTMLElement.prototype, 'clientWidth', original);
    }
  };

  it('keeps a fit below 50% as the lower limit and shows the real range', () => {
    withNarrowWrapper(280, () => {
      const store = makeStore();
      renderWith(store, (s) => <FloorPlan store={s} />);
      // 40 columns of 16 units in 280 px: 43.75%, rounded to 44%.
      expect(zoomText()).toBe('Zoom 44% (44% to 400%)');
      fireEvent.click(screen.getByRole('button', { name: 'Fit' }));
      expect(zoomText()).toBe('Zoom 44% (44% to 400%)');
      fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
      expect(zoomText()).toBe('Zoom 44% (44% to 400%)');
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      expect(zoomText()).toBe('Zoom 55% (44% to 400%)');
      fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
      expect(zoomText()).toBe('Zoom 44% (44% to 400%)');
    });
  });

  it('keeps the usual 50% floor and the usual label when the fit is not below 50%', () => {
    withNarrowWrapper(640, () => {
      const store = makeStore();
      renderWith(store, (s) => <FloorPlan store={s} />);
      expect(zoomText()).toBe('Zoom 100% (50% to 400%)');
      for (let i = 0; i < 8; i += 1) fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
      expect(zoomText()).toBe('Zoom 50% (50% to 400%)');
    });
  });
});

describe('R5-6 each screen change is one history entry', () => {
  it('pushes an entry per screen, and Back and Forward restore the screen with the edit still in memory', async () => {
    const store = makeStore();
    const stop = installHistory(store);
    try {
      const first = window.history.length;
      act(() => store.dispatch({ type: 'cohort/set', id: 'doors', patch: { count: 60 } }));
      expect(window.history.length).toBe(first);
      act(() => store.dispatch({ type: 'screen/set', screen: 'compare' }));
      act(() => store.dispatch({ type: 'screen/set', screen: 'print' }));
      expect(window.history.length).toBe(first + 2);
      act(() => store.dispatch({ type: 'screen/set', screen: 'print' }));
      expect(window.history.length).toBe(first + 2);

      window.history.back();
      await waitFor(() => expect(store.getState().screen).toBe('compare'));
      window.history.back();
      await waitFor(() => expect(store.getState().screen).toBe('plan'));
      expect(store.getState().scenario.cohorts.find((c) => c.id === 'doors')?.count).toBe(60);
      // Going back pushes nothing.
      expect(window.history.length).toBe(first + 2);
      window.history.forward();
      await waitFor(() => expect(store.getState().screen).toBe('compare'));
      expect(window.history.length).toBe(first + 2);
    } finally {
      stop();
    }
  });

  it('keeps the landing screen out of the history and gives the first plan screen the page own entry', () => {
    const store = makeLandingStore();
    const stop = installHistory(store);
    try {
      const length = window.history.length;
      act(() => store.dispatch({ type: 'screen/set', screen: 'plan' }));
      expect(window.history.length).toBe(length);
      expect(window.history.state).toMatchObject({ rehearsalPlace: { screen: 'plan' } });
      act(() => store.dispatch({ type: 'screen/set', screen: 'compare' }));
      // A new entry on top of the plan one: the entries after the current one are dropped, so the length is the position plus one.
      expect(window.history.state).toMatchObject({ rehearsalPlace: { screen: 'compare' } });
    } finally {
      stop();
    }
  });
});