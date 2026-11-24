// "Try a change": keep this plan as it is and open an editable copy beside it, with the original as the Compare baseline and the
// copy as the candidate. With three plans open the copy needs a tab, so the person is asked first and can cancel.
import { useRef, useState, type ReactElement } from 'react';
import { tryChangeReplaceIndex } from '../state/reducer';
import type { EditorStore } from '../state/store';
import { useEditorState } from '../state/useEditorState';

export function TryChange({ store, afterCopy }: { store: EditorStore; /** Where focus goes once the copy is open, when this button is no longer on screen. */ afterCopy?: () => void }): ReactElement {
  const state = useEditorState(store);
  const [asking, setAsking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const replaceIndex = tryChangeReplaceIndex(state);
  const replaced = replaceIndex === null ? undefined : state.scenarios[replaceIndex];

  const finish = (): void => {
    setAsking(false);
    if (afterCopy !== undefined) afterCopy();
    else button.current?.focus();
  };
  const press = (): void => {
    if (replaceIndex === null) {
      store.dispatch({ type: 'scenario/try-change' });
      finish();
    } else {
      setAsking(true);
    }
  };

  return (
    <>
      <button type="button" ref={button} data-testid="try-a-change" onClick={press}>Try a change</button>
      {asking && replaced !== undefined && replaceIndex !== null ? (
        <div role="group" aria-label="Confirm try a change" className="confirm-try-change">
          <p>{`Three plans are open. Replace "${replaced.title}" with an editable copy of "${state.scenario.title}"? Unsaved edits in it will be lost.`}</p>
          <button type="button" onClick={() => { store.dispatch({ type: 'scenario/try-change', replaceIndex }); finish(); }}>Replace</button>{' '}
          <button type="button" onClick={() => { setAsking(false); button.current?.focus(); }}>Cancel</button>
        </div>
      ) : null}
    </>
  );
}
