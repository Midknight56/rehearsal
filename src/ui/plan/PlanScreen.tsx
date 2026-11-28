// The Plan screen. Tasks 7 to 11 add the import dialog, the floor plan, the run panel, the result tables and the game view.
import { useEffect, type ReactElement } from 'react';
import type { EditorStore } from '../state/store';
import { useEditorState } from '../state/useEditorState';
import { ArrivalsTable } from './ArrivalsTable';
import { AssumptionsPanel } from './AssumptionsPanel';
import { LayoutPanel } from './LayoutPanel';
import { ScenarioTabs } from './ScenarioTabs';
import { TryChange } from './TryChange';
import { StationsTable } from './StationsTable';
import { ImportDialog } from '../import/ImportDialog';
import { Templates } from '../import/Templates';
import { FloorPlan } from '../floorplan/FloorPlan';
import { GameViewPanel } from '../game/GameViewPanel';
import { ResultTables } from '../results/ResultTables';
import { RunPanel } from '../run/RunPanel';
import type { RunController } from '../run/controller';
import { createPrefsStore, type Prefs } from '../../storage/prefs';
import { useHeadingFocus } from '../focus';
import { focusSimulate, takePendingGameViewFocus } from '../navigation';
import { OpenJson } from '../import/OpenJson';
import type { SavedScenarios } from '../saved';
import { SaveBar } from '../SaveBar';
import { SaveError } from '../SaveError';
import { ShareLinkButton } from '../ShareLinkButton';
import { PrintControls } from '../print/PrintControls';
import { TopBar } from '../TopBar';
import { HIDDEN_RESULTS_TEXT, useInvalidFields } from './invalidFields';

export function PlanScreen({ store, controller, saved }: { store: EditorStore; controller: RunController; saved?: SavedScenarios }): ReactElement {
  const state = useEditorState(store);
  const invalid = useInvalidFields();
  useHeadingFocus();
  // Opened by the Game view tab with no run: the section is only the Simulate button, so focus goes there. With a run, the game view panel moves focus to its own heading once it has loaded the trace.
  useEffect(() => {
    const s = store.getState();
    const stored = s.results[s.currentIndex];
    if (stored === undefined || stored.status === 'none') {
      if (takePendingGameViewFocus()) focusSimulate();
    }
  }, [store]);
  // A field keeps its own draft and its error. Keyed by the tab, the fields of another scenario start from that scenario's stored values.
  const tabKey = state.tabKeys[state.currentIndex] ?? state.scenario.id;
  const canUndo = (state.past[state.currentIndex]?.length ?? 0) > 0;
  const canRedo = (state.future[state.currentIndex]?.length ?? 0) > 0;

  const setMotion = (motion: Prefs['motion']): void => {
    const prefs: Prefs = { version: 1, motion };
    store.dispatch({ type: 'prefs/set', prefs });
    try {
      createPrefsStore(window.localStorage).write(prefs);
    } catch {
      createPrefsStore(null).write(prefs);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      if (target !== null && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) store.dispatch({ type: 'undo' });
      else if ((key === 'z' && e.shiftKey) || key === 'y') store.dispatch({ type: 'redo' });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store]);

  return (
    <>
    {/* The Compare tab opens Compare; a second Compare button beside it read as a different thing to first-time testers. */}
    <TopBar store={store}>
      <PrintControls store={store} part="sheet" />
    </TopBar>
    <main>
      <h1>{state.scenario.title}</h1>
      <ScenarioTabs store={store} />
      <div className="toolbar" role="group" aria-label="Edit">
        <span className="edit-pair">
          <button type="button" aria-disabled={canUndo ? undefined : 'true'} onClick={() => { if (canUndo) store.dispatch({ type: 'undo' }); }}>Undo</button>
          {canUndo ? null : <span className="muted">Nothing to undo.</span>}
        </span>
        <span className="edit-pair">
          <button type="button" aria-disabled={canRedo ? undefined : 'true'} onClick={() => { if (canRedo) store.dispatch({ type: 'redo' }); }}>Redo</button>
          {canRedo ? null : <span className="muted">Nothing to redo.</span>}
        </span>
        <button type="button" onClick={() => store.dispatch({ type: 'import/open' })}>Import</button>
        <TryChange store={store} />
        <Templates />
        <OpenJson store={store} label="Open JSON" />
        <PrintControls store={store} part="workbook" />
        {saved === undefined ? null : <SaveBar store={store} saved={saved} />}
        <ShareLinkButton store={store} />
        <label>
          Motion{' '}
          <select value={state.prefs.motion} onChange={(e) => setMotion(e.target.value as Prefs['motion'])}>
            <option value="system">System</option>
            <option value="reduce">Reduce</option>
            <option value="allow">Allow</option>
          </select>
        </label>
      </div>
      {saved === undefined ? null : <SaveError store={store} onRetry={() => void saved.save()} />}
      <ImportDialog store={store} />
      <div className="plan-grid">
        <div>
          <section className="panel" id="arrivals-table" aria-label="Arrivals"><ArrivalsTable key={tabKey} store={store} /></section>
          <section className="panel" aria-label="Stations"><StationsTable key={tabKey} store={store} /></section>
        </div>
        <div>
          {/* After the tables in DOM and Tab order, beside them on screen, so a drag starts in the first viewport. */}
          <section className="panel" aria-labelledby="floor-plan-heading">
            <h2 id="floor-plan-heading">Floor plan</h2>
            <FloorPlan store={store} />
            <RunPanel store={store} controller={controller} />
          </section>
          <section className="panel" aria-label="Layout"><LayoutPanel key={tabKey} store={store} /></section>
          <section className="panel" aria-label="Assumptions"><AssumptionsPanel key={tabKey} store={store} /></section>
        </div>
      </div>
      <section className="panel" aria-label="Run and results">
        {invalid.length === 0 ? null : <p className="field-error" data-testid="results-hidden">{HIDDEN_RESULTS_TEXT}</p>}
        <div hidden={invalid.length > 0 ? true : undefined}>
          <GameViewPanel store={store} />
          <ResultTables store={store} />
        </div>
      </section>
    </main>
    </>
  );
}
