// One tab per open scenario, labelled with its title. Switching tabs never touches another tab's results or history.
import type { MouseEvent, ReactElement } from 'react';
import type { EditorStore } from '../state/store';
import { useEditorState } from '../state/useEditorState';
import { focusFirstCount, focusScenarioChoices, focusSimulate } from '../navigation';

/** A step link goes to its place with focus there. A click with a modifier key keeps the browser's own link behaviour. */
function goTo(e: MouseEvent<HTMLAnchorElement>, go: () => void): void {
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go();
}

export function ScenarioTabs({ store }: { store: EditorStore }): ReactElement {
  const state = useEditorState(store);
  return (
    <nav aria-label="Scenarios">
      <div className="plan-steps">
        {/* First in the page order after the tab bar, so Tab reaches it before the step links. Only step 1 carries a sentence: with three, the row
            wraps at 1,280 px and pushes the floor plan down. */}
        <button type="button" onClick={() => focusSimulate()}>Go to the run</button>
        <ol aria-label="How to use this page">
          <li>
            <a href="#scenario-choices" onClick={(e) => goTo(e, focusScenarioChoices)}>Pick a plan</a>
            <span className="muted">Choose the plan to edit. To test two plans, open Compare.</span>
          </li>
          <li>
            <a href="#arrivals-table" onClick={(e) => goTo(e, focusFirstCount)}>Change a number</a>
          </li>
          <li>
            <a href="#run-panel" onClick={(e) => goTo(e, focusSimulate)}>Press Simulate</a>
          </li>
        </ol>
      </div>
      <ul className="tabs" id="scenario-choices">
        {state.scenarios.map((scenario, index) => {
          const key = state.tabKeys[index] ?? scenario.id;
          return (
            <li key={key}>
              <button
                type="button"
                data-testid={`scenario-tab-${key}`}
                aria-current={index === state.currentIndex ? 'true' : undefined}
                onClick={() => store.dispatch({ type: 'scenario/select-tab', index })}
              >
                {scenario.title}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
