// @vitest-environment jsdom
// Blind test fixes, round 4 (2026-11-22): component and store tests. docs/acceptance/blind-test-fixes-2026-11-22-r4.md lists every row.
import { act, fireEvent, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { scenarioHash } from '../../src/domain/hash';
import { formatMetricValue } from '../../src/simulation/metrics';
import { simulate, type RunResult } from '../../src/simulation/simulate';
import { Landing } from '../../src/ui/landing/Landing';
import { PlanScreen } from '../../src/ui/plan/PlanScreen';
import type { RunController } from '../../src/ui/run/controller';
import { RunPanel } from '../../src/ui/run/RunPanel';
import { STALE_LABEL } from '../../src/ui/state/selectors';
import type { EditorStore } from '../../src/ui/state/store';
import { harborHall } from './generators';
import { makeStore, renderWith } from './render';

const fakeController = (): RunController => ({ start: vi.fn(() => 1), cancel: vi.fn(), activeRunId: () => null });

const load = async (store: EditorStore, make?: (r: RunResult) => RunResult): Promise<RunResult> => {
  const snapshot = store.getState().scenario;
  const hash = await scenarioHash(snapshot);
  const base = simulate(snapshot, 0, { trace: false, scenarioHash: hash });
  const result = make === undefined ? base : make(base);
  act(() => {
    store.dispatch({ type: 'hash/computed', tabIndex: 0, revision: snapshot.revision, hash });
    store.dispatch({ type: 'run/started', runId: 1, tabIndex: 0 });
    store.dispatch({ type: 'run/result', runId: 1, tabIndex: 0, result, snapshot, hash });
    store.dispatch({ type: 'run/finished', runId: 1, outcome: 'complete' });
  });
  return result;
};

describe('R4-1 the result card under Simulate', () => {
  it('is absent before a run and shows three named numbers after one', async () => {
    const store = makeStore();
    renderWith(store, (s) => <RunPanel store={s} controller={fakeController()} />);
    expect(screen.queryByRole('group', { name: 'Result summary' })).toBeNull();
    const r = await load(store);
    const card = screen.getByRole('group', { name: 'Result summary' });
    const names = within(card).getAllByRole('term').map((t) => t.textContent);
    expect(names).toEqual(['Mean wait in line', 'Longest line', 'Busiest station']);
    const text = card.textContent ?? '';
    expect(text).toContain(formatMetricValue(r.metrics.queueWait.mean));
    expect(text).toContain(`${formatMetricValue(r.metrics.queues.maxLength)} people`);
    const busiest = [...r.metrics.stations].sort((a, b) => (b.utilization.value ?? 0) - (a.utilization.value ?? 0))[0]!;
    expect(text).toContain(formatMetricValue(busiest.utilization));
    expect(text).toContain('Scenario results, not a forecast.');
    expect(within(card).getByRole('button', { name: 'Watch this run' })).toBeTruthy();
    // The card is not a second live region.
    expect(card.querySelector('[role="status"], [aria-live]')).toBeNull();
  });

  it('says Stale, rerun once the plan changes after the run', async () => {
    const store = makeStore();
    renderWith(store, (s) => <RunPanel store={s} controller={fakeController()} />);
    await load(store);
    expect(within(screen.getByRole('group', { name: 'Result summary' })).queryByText(STALE_LABEL)).toBeNull();
    act(() => store.dispatch({ type: 'cohort/set', id: 'doors', patch: { count: 100 } }));
    await vi.waitFor(() => expect(within(screen.getByRole('group', { name: 'Result summary' })).getByText(STALE_LABEL)).toBeTruthy());
  });

  it('shows n/a for an undefined average, never 0', async () => {
    const { baseline } = harborHall();
    const empty = { ...baseline, cohorts: baseline.cohorts.map((c) => ({ ...c, count: 0 })) };
    const store = makeStore([empty], ['empty']);
    renderWith(store, (s) => <RunPanel store={s} controller={fakeController()} />);
    await load(store);
    const card = screen.getByRole('group', { name: 'Result summary' });
    expect(within(card).getByText('Mean wait in line').nextElementSibling?.textContent).toBe('n/a');
    expect(card.textContent).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('keeps the conditioned mark and its note when the run hit the drain cap', async () => {
    const store = makeStore();
    renderWith(store, (s) => <RunPanel store={s} controller={fakeController()} />);
    await load(store, (r) => ({
      ...r,
      completion: 'drain-capped',
      unfinished: ['doors#0000', 'doors#0001'],
      metrics: { ...r.metrics, queueWait: { ...r.metrics.queueWait, mean: { ...r.metrics.queueWait.mean, conditioned: true, note: 'from 118 of 120 admitted attendees; 2 unfinished at the drain cap' } } },
    }));
    const card = screen.getByRole('group', { name: 'Result summary' });
    expect(within(card).getByText('Mean wait in line').nextElementSibling?.textContent).toMatch(/\*$/);
    expect(card.textContent).toContain('from 118 of 120 admitted attendees; 2 unfinished at the drain cap');
  });
});

describe('R4-2 the three step guide', () => {
  it('lists three steps in plain words and each one is a link to its place', () => {
    const store = makeStore();
    renderWith(store, (s) => <PlanScreen store={s} controller={fakeController()} />);
    const guide = screen.getByRole('list', { name: 'How to use this page' });
    const items = within(guide).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(within(guide).getAllByRole('link').map((l) => l.textContent)).toEqual(['Pick a plan', 'Change a number', 'Press Simulate']);
    expect(guide.textContent).not.toMatch(/[\u2010-\u2015]/);
  });

  it('comes before the Arrivals table in the page', () => {
    const store = makeStore();
    renderWith(store, (s) => <PlanScreen store={s} controller={fakeController()} />);
    const guide = screen.getByRole('list', { name: 'How to use this page' });
    const arrivals = screen.getByRole('region', { name: 'Arrivals' });
    expect(guide.compareDocumentPosition(arrivals) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('moves focus to Simulate from the third step', () => {
    Element.prototype.scrollIntoView = vi.fn();
    const store = makeStore();
    renderWith(store, (s) => <PlanScreen store={s} controller={fakeController()} />);
    fireEvent.click(screen.getByRole('link', { name: 'Press Simulate' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Simulate' }));
  });
});

describe('R4-3 the first line of the home page', () => {
  it('says who it is for and what it does, before the pitch line', () => {
    const store = makeStore();
    renderWith(store, (s) => <Landing store={s} />);
    const first = document.querySelector('.landing-intro p');
    expect(first?.textContent).toBe('For event organisers: test a check in line or event layout before the day.');
    expect(screen.getByText('A spreadsheet, a floor plan and a game engine, stitched into an event rehearsal.')).toBeTruthy();
  });
});

describe('R4-4 a refused edit does not follow the person to another screen', () => {
  it('clears the refusal text when the screen changes, and keeps other messages', () => {
    const store = makeStore();
    act(() => store.dispatch({ type: 'cohort/set', id: 'doors', patch: { count: 99999 } }));
    expect(store.getState().status).toBe('At most 5,000 attendees in total (got 99,999).');
    act(() => store.dispatch({ type: 'screen/set', screen: 'compare' }));
    expect(store.getState().status).toBe('');
    act(() => store.setStatus('Opened "Fair".'));
    act(() => store.dispatch({ type: 'screen/set', screen: 'plan' }));
    expect(store.getState().status).toBe('Opened "Fair".');
  });

  it('keeps the refusal while the person stays on the Plan screen', () => {
    const store = makeStore();
    act(() => store.dispatch({ type: 'cohort/set', id: 'doors', patch: { count: 99999 } }));
    act(() => store.dispatch({ type: 'select', selection: { kind: 'cohort', id: 'doors' } }));
    expect(store.getState().status).toBe('At most 5,000 attendees in total (got 99,999).');
  });
});

describe('R4-4 and R4-5 style rules', () => {
  const css = readFileSync('src/ui/styles/app.css', 'utf8');

  it('marks an invalid field with a rule that is not outranked by the field rule', () => {
    // The field rule is input:not(...):not(...):not(...):not(...) (specificity 0,4,1); the invalid rule must be at least as specific and later.
    const field = css.indexOf('input:not([type="radio"]):not([type="checkbox"]):not([type="range"]):not([type="file"]),');
    const invalid = css.search(/input:not\(\[type="radio"\]\):not\(\[type="checkbox"\]\):not\(\[type="range"\]\):not\(\[type="file"\]\)\[aria-invalid="true"\]/);
    expect(field).toBeGreaterThan(-1);
    expect(invalid).toBeGreaterThan(field);
  });

  it('draws no line for an empty status line on every screen size, and does not give up its room', () => {
    // Only the rules outside every @media block.
    let depth = 0;
    let top = '';
    for (const ch of css.replace(/\/\*[\s\S]*?\*\//g, '')) {
      if (ch === '{' && depth === 0 && /@media\s[^{]*$/.test(top)) {
        top = top.replace(/@media\s[^{]*$/, '');
        depth = 1;
      }
      else if (depth > 0 && ch === '{') depth += 1;
      else if (depth > 0 && ch === '}') depth -= 1;
      else if (depth === 0) top += ch;
    }
    expect(top).toMatch(/#status:empty\s*\{[^}]*border-bottom-color:\s*transparent/);
    // Room stays reserved: a message that appears must not move the page under a click that is under way.
    expect(top).not.toMatch(/#status:empty\s*\{[^}]*(min-height|padding|border:\s*0)/);
  });
});
