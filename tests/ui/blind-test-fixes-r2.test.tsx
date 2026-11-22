// @vitest-environment jsdom
// Blind test fixes, round 2 (2026-11-21): component tests for round 2 blind test fixes.
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Landing } from '../../src/ui/landing/Landing';
import { LayoutPanel } from '../../src/ui/plan/LayoutPanel';
import { PlanScreen } from '../../src/ui/plan/PlanScreen';
import { resetInvalidFieldsForTest } from '../../src/ui/plan/invalidFields';
import { StationsTable } from '../../src/ui/plan/StationsTable';
import { RunPanel } from '../../src/ui/run/RunPanel';
import type { RunController } from '../../src/ui/run/controller';
import { makeStore, renderWith } from './render';

afterEach(() => resetInvalidFieldsForTest());

const fakeController = (): RunController => ({
  start: vi.fn(() => 1),
  cancel: vi.fn(),
  activeRunId: () => null,
});

describe('round 2 blind test fixes (unit/component)', () => {
  it('Landing shows what the app is for as its first line', () => {
    const store = makeStore();
    renderWith(store, (s) => <Landing store={s} />);
    const intro = screen.getByText('For event organisers: test a check in line or event layout before the day.');
    expect(intro).toBeTruthy();
    expect(screen.getByText('A spreadsheet, a floor plan and a game engine, stitched into an event rehearsal.')).toBeTruthy();
  });

  it('PlanScreen renders Simulate near the top of the plan page under Floor plan', () => {
    const store = makeStore();
    const controller = fakeController();
    renderWith(store, (s) => <PlanScreen store={s} controller={controller} />);
    const runPanel = document.querySelector('.run-panel');
    expect(runPanel).toBeTruthy();
    expect(runPanel?.querySelector('button')?.textContent).toBe('Simulate');
  });

  it('Blocked cells inputs have visible placeholder attributes x and y', () => {
    const store = makeStore();
    renderWith(store, (s) => <LayoutPanel store={s} />);
    const x = screen.getByLabelText('Blocked cell x') as HTMLInputElement;
    const y = screen.getByLabelText('Blocked cell y') as HTMLInputElement;
    expect(x.placeholder).toBe('x');
    expect(y.placeholder).toBe('y');
  });

  it('clearing an invalid route clears the Run blocked banner', () => {
    const store = makeStore();
    act(() => store.dispatch({ type: 'run/blocked', message: 'Run blocked: route error' }));
    expect(store.getState().run.status).toBe('blocked');
    expect(store.getState().status).toContain('Run blocked:');

    // Committing a valid cohort edit clears the banner
    act(() => store.dispatch({ type: 'cohort/set', id: 'doors', patch: { route: ['checkin', 'packs'] } }));
    expect(store.getState().run.status).toBe('idle');
    expect(store.getState().status).not.toContain('Run blocked:');
  });

  it('clearing an invalid field error resets run.status and clears Run blocked banner', async () => {
    const store = makeStore();
    const controller = fakeController();
    renderWith(store, (s) => (
      <>
        <StationsTable store={s} />
        <RunPanel store={s} controller={controller} />
      </>
    ));
    const servers = screen.getByRole('textbox', { name: 'servers of checkin' });
    fireEvent.change(servers, { target: { value: '0' } });
    fireEvent.blur(servers);
    fireEvent.click(screen.getByRole('button', { name: 'Simulate' }));
    await waitFor(() => expect(store.getState().status).toContain('Run blocked'));

    // Fix field to valid 2
    fireEvent.change(servers, { target: { value: '2' } });
    fireEvent.blur(servers);
    await waitFor(() => expect(store.getState().status).not.toContain('Run blocked'));
    expect(store.getState().run.status).toBe('idle');
  });
});
