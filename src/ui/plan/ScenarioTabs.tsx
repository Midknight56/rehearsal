// One tab per open scenario, labelled with its title. Switching tabs never touches another tab's results or history.
import type { ReactElement } from 'react';
import type { EditorStore } from '../state/store';
import { useEditorState } from '../state/useEditorState';
import { focusSimulate } from '../navigation';

export function ScenarioTabs({ store }: { store: EditorStore }): ReactElement {
  const state = useEditorState(store);
  return (
    <nav aria-label="Scenarios">
      <div className="plan-steps">
        <ol aria-label="How to use this page">
          <li>Choose the plan to edit. To test two plans, open Compare.</li>
          <li>Change the plan in the tables.</li>
          <li>Activate Simulate to watch one run.</li>
        </ol>
        <button type="button" onClick={() => focusSimulate()}>Go to the run</button>
      </div>
      <ul className="tabs">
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
